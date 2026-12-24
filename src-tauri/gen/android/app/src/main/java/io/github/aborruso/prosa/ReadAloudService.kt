package io.github.aborruso.prosa

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.drawable.Icon
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.core.content.ContextCompat
import java.util.Locale

/** An article to read aloud: its paragraphs, from the one at [at]. [lang] is the page's word, to be checked. */
class SpokenArticle(val title: String, val site: String, val lang: String, val blocks: List<String>, val at: Int)

/**
 * "Read aloud" (#358): the phone's own voice reads the article, also with the screen off or from another app. It has
 * all the text from the start and never waits for the page, whose scripts may not run then. Everything here is on the
 * main thread.
 */
class ReadAloudService : Service() {
    companion object {
        private const val CHANNEL = "readAloud"
        private const val NOTIFICATION = 1
        private const val PREVIOUS = "previous"
        private const val TOGGLE = "toggle"
        private const val NEXT = "next"
        private const val STOP = "stop"
        private var waiting: SpokenArticle? = null // for the service being started

        /** The reading under way, or null. */
        var running: ReadAloudService? = null; private set

        /** Told when the paragraph, the pause or the speed changes, and at the end; true when the voice cannot read. */
        var onChange: ((failed: Boolean) -> Unit)? = null

        fun start(context: Context, article: SpokenArticle) {
            waiting = article
            ContextCompat.startForegroundService(context, Intent(context, ReadAloudService::class.java))
        }

        fun stop() {
            waiting = null
            running?.finish()
        }
    }

    private val main = Handler(Looper.getMainLooper())
    private val prefs by lazy { Prefs(this) }
    private val audio by lazy { getSystemService(AudioManager::class.java) }
    private val wake by lazy { getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "prosa:readAloud") }
    private val sound = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
    private lateinit var session: MediaSession
    private lateinit var voice: TextToSpeech
    private var voiceReady = false
    private var article: SpokenArticle? = null
    private var speech: Speech? = null
    private var speaking = false
    private var interrupted = false // silent for another sound, as a call or TalkBack's own voice: goes on after it

    /** Not paused by the person: a short interruption does not turn the pause button into play under the finger. */
    val playing get() = speaking || interrupted
    val at get() = speech?.at ?: 0

    private val focus by lazy {
        AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(sound).setWillPauseWhenDucked(true)
            .setOnAudioFocusChangeListener({ change ->
                if (change == AudioManager.AUDIOFOCUS_GAIN) {
                    if (interrupted) play()
                } else if (change == AudioManager.AUDIOFOCUS_LOSS) {
                    pause()
                } else if (speaking) {
                    speaking = false
                    interrupted = true
                    voice.stop()
                }
            }, main).build()
    }

    // The headphones were unplugged: not out loud from the phone.
    private val unplugged = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = pause()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        running = this
        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(CHANNEL, getString(R.string.read_aloud), NotificationManager.IMPORTANCE_LOW))
        session = MediaSession(this, "Prosa").apply {
            setSessionActivity(openProsa())
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() = play()
                override fun onPause() = pause()
                override fun onStop() = finish()
                override fun onSkipToNext() = next()
                override fun onSkipToPrevious() = previous()
            }, main)
        }
        ContextCompat.registerReceiver(this, unplugged, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_NOT_EXPORTED)
        voice = TextToSpeech(this) { status ->
            main.post {
                if (running != this) return@post
                voiceReady = status == TextToSpeech.SUCCESS
                if (voiceReady) begin() else fail()
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            PREVIOUS -> previous()
            TOGGLE -> toggle()
            NEXT -> next()
            STOP -> finish()
            else -> {
                article = waiting ?: article
                waiting = null
                startForeground(NOTIFICATION, notification()) // Android wants it at once, before the voice is ready
                if (article == null) finish() else if (voiceReady) begin()
            }
        }
        return START_NOT_STICKY
    }

    /** The voice is ready, and there is an article to read. */
    private fun begin() {
        val article = article ?: return
        voice.stop()
        if (!chooseVoice(article.lang)) return fail()
        voice.setAudioAttributes(sound)
        voice.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            // Called on other threads.
            override fun onStart(id: String) {}
            override fun onRangeStart(id: String, start: Int, end: Int, frame: Int) { main.post { speech?.reached(id.toInt(), start) } }
            override fun onDone(id: String) { main.post { if (speech?.finished(id.toInt()) == true && speaking) say() } }
            override fun onError(id: String, code: Int) { main.post { if (speech?.id == id.toInt()) fail() } }
            @Deprecated("Deprecated in Java")
            override fun onError(id: String) = onError(id, TextToSpeech.ERROR)
        })
        speech = Speech(article.blocks, article.at, TextToSpeech.getMaxSpeechInputLength())
        session.setMetadata(MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, article.title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, article.site).build())
        session.isActive = true
        play()
    }

    /**
     * The phone's own voice when it speaks the article's language, or the page does not say it; else the engine's voice
     * for that language. Never one that sends the text to a server.
     */
    private fun chooseVoice(lang: String): Boolean {
        val locale = Locale.forLanguageTag(lang)
        val usual = voice.defaultVoice
        fun code(of: Locale) = runCatching { of.isO3Language }.getOrNull() // engines write a language as "it" or "ita"
        if (locale.language.isEmpty() || usual != null && code(usual.locale) == code(locale)) usual?.let { voice.voice = it }
        else if (voice.setLanguage(locale) < TextToSpeech.LANG_AVAILABLE) return false
        val chosen = voice.voice ?: return true
        if (!chosen.isNetworkConnectionRequired) return true
        val local = voice.voices.orEmpty().filter {
            !it.isNetworkConnectionRequired && it.locale.language == chosen.locale.language && TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in it.features
        }
        voice.voice = local.firstOrNull { it.locale == chosen.locale } ?: local.firstOrNull() ?: return false
        return true
    }

    private fun play() {
        if (speech == null || audio.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return changed()
        speaking = true
        interrupted = false
        if (!wake.isHeld) wake.acquire()
        silence()
        say()
    }

    private fun pause() {
        if (!playing) return
        speaking = false
        interrupted = false
        voice.stop()
        audio.abandonAudioFocusRequest(focus) // another app may play as usual meanwhile
        if (wake.isHeld) wake.release()
        changed()
    }

    fun toggle() = if (playing) pause() else play()

    fun next() = move { it.next() }
    fun previous() = move { it.previous() }

    private fun move(step: (Speech) -> Unit) {
        step(speech ?: return)
        if (speaking) say() else changed()
    }

    fun changeSpeed() {
        prefs.voiceSpeed = nextSpeed(prefs.voiceSpeed)
        if (speaking) say() else changed()
    }

    private fun say() {
        val speech = speech ?: return
        val text = speech.text() ?: return finish()
        // The speed set in Android is the starting point: setSpeechRate alone would replace it.
        val usual = Settings.Secure.getInt(contentResolver, Settings.Secure.TTS_DEFAULT_RATE, 100) / 100f
        voice.setSpeechRate(usual * prefs.voiceSpeed)
        if (voice.speak(text, TextToSpeech.QUEUE_FLUSH, null, speech.id.toString()) == TextToSpeech.SUCCESS) changed() else fail()
    }

    /**
     * A second of silence, played by Prosa itself. The voice plays from another app, and Android gives the headphone
     * buttons only to an app that has played something (issuetracker.google.com/issues/65344811).
     */
    private fun silence() {
        val rate = 8000
        val track = AudioTrack.Builder().setAudioAttributes(sound).setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(rate * 2)
            .setAudioFormat(AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .build()
        track.write(ShortArray(rate), 0, rate)
        track.play()
        main.postDelayed({ track.release() }, 1500)
    }

    private fun changed() {
        val actions = PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or
            PlaybackState.ACTION_STOP or PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS
        session.setPlaybackState(PlaybackState.Builder().setActions(actions)
            .setState(if (playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f).build())
        getSystemService(NotificationManager::class.java).notify(NOTIFICATION, notification())
        onChange?.invoke(false)
    }

    private fun openProsa() = PendingIntent.getActivity(this, 0,
        Intent(this, MainActivity::class.java).setAction(Intent.ACTION_MAIN), PendingIntent.FLAG_IMMUTABLE)

    private fun command(action: String) = PendingIntent.getService(this, 0,
        Intent(this, ReadAloudService::class.java).setAction(action), PendingIntent.FLAG_IMMUTABLE)

    // From Android 13 the system draws the buttons from the session; earlier, from these actions.
    private fun notification(): Notification {
        fun button(icon: Int, label: Int, action: String) =
            Notification.Action.Builder(Icon.createWithResource(this, icon), getString(label), command(action)).build()
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_volume_up)
            .setContentTitle(article?.title)
            .setContentText(article?.site)
            .setContentIntent(openProsa())
            .setDeleteIntent(command(STOP))
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(button(R.drawable.ic_skip_previous, R.string.previous_paragraph, PREVIOUS))
            .addAction(if (playing) button(R.drawable.ic_pause, R.string.pause, TOGGLE) else button(R.drawable.ic_play, R.string.play, TOGGLE))
            .addAction(button(R.drawable.ic_skip_next, R.string.next_paragraph, NEXT))
            .setStyle(Notification.MediaStyle().setMediaSession(session.sessionToken).setShowActionsInCompactView(0, 1, 2))
            .build()
    }

    private fun fail() = finish(failed = true)

    private fun finish(failed: Boolean = false) {
        if (running != this) return
        running = null
        speaking = false
        interrupted = false
        speech = null
        voice.stop()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
        onChange?.invoke(failed)
    }

    // Prosa closed from the recent apps: the reading closes with it.
    override fun onTaskRemoved(rootIntent: Intent?) = finish()

    override fun onDestroy() {
        finish()
        unregisterReceiver(unplugged)
        audio.abandonAudioFocusRequest(focus)
        if (wake.isHeld) wake.release()
        voice.shutdown()
        session.release()
        super.onDestroy()
    }
}
