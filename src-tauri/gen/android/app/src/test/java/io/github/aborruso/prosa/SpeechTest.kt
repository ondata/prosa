package io.github.aborruso.prosa

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SpeechTest {
    @Test
    fun readsParagraphAfterParagraphToTheEnd() {
        val speech = Speech(listOf("Uno.", "Due.", "Tre."), 1, 100)
        assertEquals("Due.", speech.text())
        assertTrue(speech.finished(speech.id))
        assertEquals("Tre.", speech.text())
        assertTrue(speech.finished(speech.id))
        assertTrue(speech.ended)
        assertNull(speech.text())
    }

    @Test
    fun whatIsSaidOfAnEarlierTextCountsForNothing() {
        val speech = Speech(listOf("Uno.", "Due.", "Tre."), 0, 100)
        speech.text()
        val old = speech.id
        speech.next()
        assertFalse(speech.finished(old))
        speech.reached(old, 2)
        assertEquals("Due.", speech.text())
    }

    @Test
    fun afterAPauseItGoesOnFromTheSameWord() {
        val speech = Speech(listOf("C’era una volta un pezzo di legno."), 0, 100)
        speech.text()
        speech.reached(speech.id, 6)
        assertEquals("una volta un pezzo di legno.", speech.text())
        speech.reached(speech.id, 4) // counted from the text given last
        assertEquals("volta un pezzo di legno.", speech.text())
    }

    @Test
    fun aLongParagraphIsReadInPiecesWithNothingLost() {
        val speech = Speech(listOf("Prima frase. Seconda frase lunga", "Fine."), 0, 15)
        val read = mutableListOf<String>()
        while (true) {
            read += speech.text() ?: break
            assertTrue(speech.finished(speech.id))
        }
        assertEquals(listOf("Prima frase.", " Seconda frase ", "lunga", "Fine."), read)
        assertEquals("abcde", Speech(listOf("abcdefgh"), 0, 5).text())
    }

    @Test
    fun movingStaysInTheArticle() {
        val speech = Speech(listOf("Uno.", "Due."), 0, 100)
        speech.previous()
        assertEquals(0, speech.at)
        speech.next()
        speech.next()
        assertEquals(1, speech.at)
    }

    @Test
    fun theSpeedsGoRound() {
        assertEquals(listOf(1f, 1.2f, 1.5f, 2f, 0.8f), SPEEDS.map(::nextSpeed))
        assertEquals(1.2f, nextSpeed(1.1f))
    }
}
