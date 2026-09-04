import { useEffect, useRef, useState } from 'react'
import api from '../axios.js'

const SUGGESTIONS = [
  { label: 'بدائل دواء', prompt: 'ما هي البدائل لدواء معين؟' },
  { label: 'تداخلات دوائية', prompt: 'هل هناك تداخلات دوائية يجب الانتباه لها؟' },
  { label: 'الجرعات', prompt: 'ما هي الجرعة المناسبة لهذا الدواء؟' },
  { label: 'بحث في المخزن', prompt: 'ابحث عن منتج في المخزن' },
  { label: 'أعراض جانبية', prompt: 'ما هي الأعراض الجانبية لهذا الدواء؟' },
  { label: 'معلومات عامّة', prompt: 'أعطني معلومات عامة عن صيدلية الدواء' },
]

function AiAssistant() {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const messagesEndRef = useRef(null)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const sendWithText = async (text) => {
    if (!text || isLoading) return

    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'user', text }])
    setInput('')
    setIsLoading(true)

    try {
      const response = await api.post('/ai/chat', { message: text })
      const answer = response.data?.response || response.data?.message || 'لم يصل رد من المساعد.'
      const source = response.data?.source

      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: source === 'gemini' || source === 'openai' ? answer : `${answer}\n\n⚡ رد محلي`,
        },
      ])
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: error.response?.data?.message || 'تعذر إرسال السؤال. تأكد من تشغيل الباك إند ثم حاول مرة ثانية.',
        },
      ])
    } finally {
      setIsLoading(false)
    }
  }

  const handleSend = () => sendWithText(input.trim())

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleSuggestion = (prompt) => {
    sendWithText(prompt)
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5 px-3 sm:px-4 pb-6" dir="rtl">
      {/* Header */}
      <div className="text-right">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 dark:text-gray-50 mb-1">
          المساعد الصيدلاني الذكي
        </h1>
        <p className="text-sm sm:text-base text-gray-500 dark:text-gray-400">
          اسأل عن البدائل، التداخلات، الجرعات، أو ابحث داخل منتجات المخزن.
        </p>
      </div>

      {/* Chat container */}
      <div className="card flex flex-col h-[65vh] sm:h-[70vh] overflow-hidden">
        {/* Messages area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center px-4">
              {/* Empty state icon */}
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-accent-100 dark:bg-accent-900/40 flex items-center justify-center mb-4 shadow-soft">
                <svg className="w-8 h-8 sm:w-10 sm:h-10 text-accent-600 dark:text-accent-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 0 0-2.455 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z" />
                </svg>
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-gray-800 dark:text-gray-100 mb-1.5">
                شلون أگدر أساعدك؟
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-6 max-w-sm">
                اكتب اسم دواء، مادة فعالة، باركود، أو سؤال صيدلاني عام.
              </p>

              {/* Suggested prompts */}
              <div className="flex flex-wrap justify-center gap-2 max-w-lg">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => handleSuggestion(s.prompt)}
                    className="btn-outline btn-sm text-xs sm:text-sm rounded-full"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-start' : 'justify-end'}`}
              >
                <div
                  className={`max-w-[85%] sm:max-w-[75%] whitespace-pre-wrap text-sm sm:text-base leading-7 ${
                    msg.role === 'user'
                      ? 'bg-accent-600 text-white rounded-2xl rounded-tr-sm px-4 py-3 shadow-soft'
                      : 'bg-gray-100 dark:bg-gray-700/60 text-gray-800 dark:text-gray-100 rounded-2xl rounded-tl-sm px-4 py-3 border border-gray-200/60 dark:border-gray-600/60'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))
          )}

          {/* Typing indicator */}
          {isLoading && (
            <div className="flex justify-end">
              <div className="bg-gray-100 dark:bg-gray-700/60 border border-gray-200/60 dark:border-gray-600/60 rounded-2xl rounded-tl-sm px-4 py-3">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-accent-500 animate-bounce [animation-delay:-0.3s]" />
                  <span className="w-2 h-2 rounded-full bg-accent-500 animate-bounce [animation-delay:-0.15s]" />
                  <span className="w-2 h-2 rounded-full bg-accent-500 animate-bounce" />
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input area */}
        <div className="p-3 sm:p-4 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
          <div className="flex gap-2 sm:gap-3 items-end">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="اكتب سؤالك هنا..."
              rows={1}
              className="input resize-none flex-1 min-h-[2.75rem] max-h-28"
              disabled={isLoading}
            />
            <button
              type="button"
              onClick={handleSend}
              disabled={isLoading || !input.trim()}
              className="btn-primary btn-md h-11 shrink-0"
            >
              <svg className="w-5 h-5 rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5" />
              </svg>
              <span className="hidden sm:inline">إرسال</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default AiAssistant
