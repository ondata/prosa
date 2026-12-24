package io.github.aborruso.prosa

/** How fast "Read aloud" reads, as times the voice speed set in Android. */
val SPEEDS = listOf(0.8f, 1f, 1.2f, 1.5f, 2f)

/** The speed after [speed]; from the last one, the first. */
fun nextSpeed(speed: Float) = SPEEDS.firstOrNull { it > speed } ?: SPEEDS.first()

/**
 * Where "Read aloud" (#358) is in the article, without the voice itself: [blocks] are its paragraphs, read from [at].
 * A voice takes at most [max] characters at a time. Each text given to it has an [id]: what the voice says about an
 * earlier one, stopped in the meantime, counts for nothing.
 */
class Speech(private val blocks: List<String>, at: Int, private val max: Int) {
    var at = at.coerceIn(0, maxOf(0, blocks.lastIndex)); private set
    var id = 0; private set
    private var from = 0 // the characters of the paragraph before the text given to the voice
    private var heard = 0 // the characters of the paragraph read so far

    val ended get() = at >= blocks.size

    /** The text to read now, from where the voice was stopped; null at the end of the article. */
    fun text(): String? {
        val rest = blocks.getOrNull(at)?.substring(heard) ?: return null
        id++
        from = heard
        return rest.take(cut(rest))
    }

    /** The voice is at [start] of the text [id]. */
    fun reached(id: Int, start: Int) {
        if (id == this.id && !ended) heard = (from + start).coerceIn(from, blocks[at].length)
    }

    /** The voice has read the text [id]: on to what follows. False when the text is an earlier one. */
    fun finished(id: Int): Boolean {
        if (id != this.id || ended) return false
        val rest = blocks[at].substring(from)
        val end = from + cut(rest)
        if (end < blocks[at].length) heard = end else move(at + 1)
        return true
    }

    fun next() = move(minOf(at + 1, blocks.lastIndex))
    fun previous() = move(maxOf(at - 1, 0))

    private fun move(to: Int) {
        at = to
        heard = 0
        id++
    }

    /** How much of [text] fits: up to the end of a sentence, or of a word, when it is too long. */
    private fun cut(text: String): Int {
        if (text.length <= max) return text.length
        val part = text.take(max)
        val sentence = part.indexOfLast { it in ".!?…。" } + 1
        val space = part.lastIndexOf(' ') + 1
        return if (sentence > 0) sentence else if (space > 0) space else max
    }
}
