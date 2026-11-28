
import { useState, useRef } from 'react'

const SUBJECTS = [
    'Hindi',
    'English',
    'Mathematics',
    'EVS',
    'Science',
    'Social Science',
]

const LANGUAGES = ['Hindi', 'Bhojpuri', 'English', 'Maithili', 'Magahi']
const DIFFICULTIES = ['Easy', 'Medium', 'Hard']

const styles = {
    select: {
        width: '100%',
        padding: '12px',
        border: '1px solid #e8e2f3',
        borderRadius: '10px',
        background: '#fff',
        color: '#39265f',
        fontSize: '13px',
        outline: 'none',
    },
    label: {
        display: 'block',
        marginBottom: '7px',
        fontSize: '12px',
        fontWeight: 800,
        color: '#625477',
    },
}

export default function ReadingCoach({ language = 'Hindi', profile }) {
    const [subject, setSubject] = useState('Hindi')
    const [className, setClassName] = useState(profile?.class_name || 'Class 3')
    const [difficulty, setDifficulty] = useState('Easy')
    const [practiceLanguage, setPracticeLanguage] = useState(language)
    const [passage, setPassage] = useState(null)
    const [transcript, setTranscript] = useState('')
    const [feedback, setFeedback] = useState('')
    const [loading, setLoading] = useState(false)
    const [listening, setListening] = useState(false)
    const [error, setError] = useState('')
    const recognitionRef = useRef(null)
    const historyRef = useRef([])

    const generatePassage = async () => {
        setLoading(true)
        setError('')
        setTranscript('')
        setFeedback('')
        setPassage(null)
        recognitionRef.current?.stop()
        setListening(false)

        try {
            const response = await fetch('http://localhost:5000/api/reading/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    subject,
                    className,
                    difficulty,
                    language: practiceLanguage,
                    previousPassages: historyRef.current.slice(-5),
                }),
            })

            const data = await response.json()

            if (!response.ok || !data.success) {
                throw new Error(data.error || 'Passage generate nahi ho saka.')
            }

            setPassage(data.passage)
            historyRef.current = [...historyRef.current, data.passage.text]
        } catch (err) {
            setError(err.message || 'Server se connection nahi ho raha.')
        } finally {
            setLoading(false)
        }
    }

    const startReading = () => {
        if (listening && recognitionRef.current) {
            recognitionRef.current.stop()
            return
        }

        const SpeechRecognition =
            window.SpeechRecognition || window.webkitSpeechRecognition

        if (!SpeechRecognition) {
            setError('Voice reading Chrome browser mein try karo.')
            return
        }

        const recognition = new SpeechRecognition()
        recognitionRef.current = recognition
        recognition.lang =
            practiceLanguage === 'English' ? 'en-IN' : 'hi-IN'
        recognition.continuous = false
        recognition.interimResults = false

        recognition.onstart = () => {
            setListening(true)
            setTranscript('')
            setFeedback('Dhyaan se padho, main sun raha hoon… 🎧')
            setError('')
        }

        recognition.onresult = async (event) => {
            const spokenText = event.results[0][0].transcript
            setTranscript(spokenText)
            setFeedback('Reading check ho rahi hai…')

            try {
                const response = await fetch('http://localhost:5000/api/reading/feedback', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        passage: passage.text,
                        spokenText,
                        subject,
                        className,
                        language: practiceLanguage,
                    }),
                })

                const data = await response.json()

                if (!response.ok || !data.success) {
                    throw new Error(data.error || 'Feedback nahi mil saka.')
                }

                setFeedback(data.feedback)
            } catch (err) {
                setFeedback(
                    'Tumhari reading record ho gayi. Feedback abhi nahi mil saka: ' +
                    err.message
                )
            }
        }

        recognition.onerror = (event) => {
            setListening(false)

            if (event.error === 'not-allowed') {
                setError('Microphone permission Allow karo, phir dobara try karo.')
            } else if (event.error === 'no-speech') {
                setError('Awaaz nahi mili. Mic dabakar phir se bolo.')
            } else {
                setError('Mic mein dikkat hui. Dobara try karo.')
            }
        }

        recognition.onend = () => setListening(false)

        try {
            recognition.start()
        } catch {
            setListening(false)
            setError('Mic start nahi hua. Dobara try karo.')
        }
    }

    return (
        <div className="page-content subpage">
            <div className="page-title-block">
                <p className="eyebrow">READING COACH · GEMINI AI</p>
                <h2>Chalo, padh ke dikhayein! 📖</h2>
                <p>Apna subject chuno aur apni boli mein practice karo.</p>
            </div>

            <section className="panel reading-card">
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                        gap: 13,
                        marginBottom: 22,
                    }}
                >
                    <div>
                        <label style={styles.label}>📚 Subject</label>
                        <select
                            style={styles.select}
                            value={subject}
                            onChange={(e) => {
                                setSubject(e.target.value)
                                setPassage(null)
                                setFeedback('')
                            }}
                        >
                            {SUBJECTS.map((item) => (
                                <option key={item}>{item}</option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label style={styles.label}>🎓 Class</label>
                        <select
                            style={styles.select}
                            value={className}
                            onChange={(e) => {
                                setClassName(e.target.value)
                                setPassage(null)
                            }}
                        >
                            {Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`).map(
                                (item) => (
                                    <option key={item}>{item}</option>
                                )
                            )}
                        </select>
                    </div>

                    <div>
                        <label style={styles.label}>🌱 Difficulty</label>
                        <select
                            style={styles.select}
                            value={difficulty}
                            onChange={(e) => {
                                setDifficulty(e.target.value)
                                setPassage(null)
                            }}
                        >
                            {DIFFICULTIES.map((item) => (
                                <option key={item}>{item}</option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label style={styles.label}>🗣️ Language</label>
                        <select
                            style={styles.select}
                            value={practiceLanguage}
                            onChange={(e) => {
                                setPracticeLanguage(e.target.value)
                                setPassage(null)
                            }}
                        >
                            {LANGUAGES.map((item) => (
                                <option key={item}>{item}</option>
                            ))}
                        </select>
                    </div>
                </div>

                <button
                    className="primary-button full-button"
                    onClick={generatePassage}
                    disabled={loading}
                    style={{ marginBottom: 20 }}
                >
                    {loading ? '🤖 Gemini passage bana raha hai…' : '✨ Naya Random Passage Generate Karo'}
                </button>

                {error && (
                    <div className="answer-card" style={{ marginBottom: 16 }}>
                        <span>⚠️ Dikkat</span>
                        <p>{error}</p>
                        <button
                            className="secondary-button"
                            onClick={generatePassage}
                            disabled={loading}
                        >
                            Dobara try karo
                        </button>
                    </div>
                )}

                {passage && (
                    <>
                        <div className="reading-progress-label">
                            {subject} · {className} · {difficulty}
                        </div>

                        <div className="reading-progress">
                            <span style={{ width: '100%' }} />
                        </div>

                        <div className="reading-prompt">
                            <span>🔊</span>
                            <span>Zor se padho:</span>
                        </div>

                        <div className="reading-sentence" style={{ lineHeight: 1.9 }}>
                            {passage.title && (
                                <div style={{ fontSize: 18, marginBottom: 12 }}>
                                    {passage.title}
                                </div>
                            )}
                            {passage.text}
                        </div>

                        {passage.question && (
                            <div className="answer-card" style={{ marginTop: 16 }}>
                                <span>💡 Passage ke baad socho</span>
                                <p>{passage.question}</p>
                            </div>
                        )}

                        <p className="reading-instruction">
                            Mic dabao aur upar diya passage zor se padho.
                        </p>

                        <button
                            className={`mic-button ${listening ? 'recording' : ''}`}
                            onClick={startReading}
                            disabled={!passage}
                        >
                            {listening ? '⏹' : '🎙️'}
                        </button>

                        <strong>{listening ? 'Sun raha hoon…' : 'Ab bolo'}</strong>

                        {transcript && (
                            <div className="answer-card">
                                <span>🗣️ Tumne kya padha:</span>
                                <p>{transcript}</p>
                            </div>
                        )}

                        {feedback && (
                            <div className="answer-card">
                                <span>📚 AI Reading Feedback</span>
                                <p>{feedback}</p>
                            </div>
                        )}

                        <div className="reading-controls">
                            <button
                                className="secondary-button"
                                onClick={generatePassage}
                                disabled={loading || listening}
                            >
                                🔄 Naya Passage
                            </button>

                            <button
                                className="primary-button"
                                onClick={generatePassage}
                                disabled={loading || listening}
                            >
                                Agla passage →
                            </button>
                        </div>
                    </>
                )}

                {!passage && !loading && !error && (
                    <div style={{ textAlign: 'center', padding: '20px 10px' }}>
                        <div style={{ fontSize: 45 }}>📖✨</div>
                        <h3 style={{ color: '#5e3aa5' }}>Practice ke liye taiyaar?</h3>
                        <p style={{ color: '#9289a7', fontSize: 13 }}>
                            Subject aur level chuno, phir Gemini AI se ek naya random passage
                            banwao.
                        </p>
                    </div>
                )}

                <div className="demo-note">
                    Gemini AI tumhare selected subject, class aur difficulty ke hisaab se
                    passage banata hai. Mic browser speech recognition se tumhari reading
                    ko text mein badalta hai. Feedback AI se milta hai. Internet connection
                    zaroori hai.
                </div>
            </section>
        </div>
    )
}
