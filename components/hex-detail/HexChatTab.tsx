'use client';

import type { RefObject } from 'react';
import ReactMarkdown from 'react-markdown';
import type { HexProperties } from '@/lib/types';
import type { ChatMessage } from './types';
import {
  Route,
  Trash2,
  Loader2,
  ArrowUpRight,
  Send,
  AlertTriangle,
} from 'lucide-react';

interface HexChatTabProps {
  selectedHexes: HexProperties[];
  uniqueKecamatans: string[];
  messages: ChatMessage[];
  chatInput: string;
  onChangeChatInput: (val: string) => void;
  chatLoading: boolean;
  botConfigured: boolean | null;
  botDegraded: boolean;
  onClearChat: () => void;
  onSendChat: (textToSend?: string) => void;
  generatingRoute: boolean;
  placesCount: number;
  routeTargetCount: number;
  onGenerateRoute: () => void;
  quickPrompts: { label: string; prompt: string }[];
  chatMessagesEndRef: RefObject<HTMLDivElement | null>;
}

export default function HexChatTab({
  selectedHexes,
  uniqueKecamatans,
  messages,
  chatInput,
  onChangeChatInput,
  chatLoading,
  botConfigured,
  botDegraded,
  onClearChat,
  onSendChat,
  generatingRoute,
  placesCount,
  routeTargetCount,
  onGenerateRoute,
  quickPrompts,
  chatMessagesEndRef,
}: HexChatTabProps) {
  const showFallbackNotice = botConfigured === false || botDegraded;

  return (
    <div className="flex flex-col h-full min-h-[440px]">
      <div className="px-3 py-2 bg-gradient-to-r from-blue-50 to-cyan-50 border-b border-cyan-100 flex items-center justify-between text-[11px] text-slate-800 shrink-0">
        <div className="flex items-center gap-1.5 truncate">
          <Route className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span className="truncate">
            {selectedHexes.length > 0 ? (
              <>
                Area:{' '}
                <strong className="text-blue-900">
                  {selectedHexes.length} Hexagon ({uniqueKecamatans.join(', ') || 'Bali'})
                </strong>
              </>
            ) : (
              'Pilih hexagon di peta untuk perencanaan rute canvassing'
            )}
          </span>
        </div>
        <button
          onClick={onClearChat}
          title="Hapus riwayat chat"
          className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {showFallbackNotice && (
        <div className="mx-2.5 mt-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2 shrink-0">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5 leading-snug">
            <p className="font-bold">
              {botConfigured === false
                ? 'Bot AI sedang dinonaktifkan di server'
                : 'Layanan Bot AI sedang sibuk / tidak merespons'}
            </p>
            <p className="text-[10px] text-amber-800">
              Fitur utama tetap berjalan normal: peta heatmap, daftar tempat & kontak, garis rute GPS 2-Opt, ekspor Google Maps, dan salin checklist WhatsApp.
            </p>
          </div>
        </div>
      )}

      {selectedHexes.length > 0 && (
        <div className="p-2.5 bg-white border-b border-slate-100 shrink-0">
          <button
            type="button"
            onClick={onGenerateRoute}
            disabled={generatingRoute || chatLoading || placesCount === 0}
            className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all"
          >
            <Route className="w-3.5 h-3.5 text-cyan-300" />
            <span>
              {generatingRoute
                ? 'Sedang Menggambar Garis Rute...'
                : `Gambar Garis Rute Canvassing (${routeTargetCount} Stop)`}
            </span>
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs bg-slate-50/60 max-h-[380px] sm:max-h-[460px]">
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`flex gap-2 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {m.role === 'assistant' && (
              <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-blue-700 to-cyan-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                <Route className="w-3.5 h-3.5 text-white" />
              </div>
            )}

            <div
              className={`max-w-[88%] rounded-2xl px-3 py-2 shadow-xs ${
                m.role === 'user'
                  ? 'bg-slate-900 text-white rounded-br-none text-[11px] leading-relaxed whitespace-pre-wrap'
                  : 'bg-white text-slate-800 border border-slate-200/80 rounded-bl-none text-[11px] shadow-xs'
              }`}
            >
              {m.role === 'user' ? (
                m.content
              ) : (
                <div className="prose prose-xs max-w-none prose-slate">
                  <ReactMarkdown
                    components={{
                      p: ({ children }) => <p className="mb-1.5 last:mb-0 leading-relaxed text-slate-700">{children}</p>,
                      strong: ({ children }) => <strong className="font-bold text-slate-900">{children}</strong>,
                      ul: ({ children }) => <ul className="my-1.5 ml-3.5 space-y-1 list-disc text-slate-700">{children}</ul>,
                      ol: ({ children }) => <ol className="my-1.5 ml-3.5 space-y-1 list-decimal font-semibold text-slate-800">{children}</ol>,
                      li: ({ children }) => <li className="leading-relaxed pl-0.5 text-slate-700 font-normal">{children}</li>,
                      h2: ({ children }) => <h2 className="text-xs font-extrabold text-slate-900 mt-2 mb-1">{children}</h2>,
                      h3: ({ children }) => <h3 className="text-[11px] font-bold text-blue-900 mt-1.5 mb-0.5">{children}</h3>,
                      blockquote: ({ children }) => (
                        <blockquote className="border-l-2 border-blue-500 pl-2 my-1.5 italic text-slate-600 bg-blue-50/50 py-0.5 rounded-r text-[10px]">
                          {children}
                        </blockquote>
                      ),
                    }}
                  >
                    {m.content}
                  </ReactMarkdown>
                </div>
              )}
            </div>
          </div>
        ))}

        {chatLoading && (
          <div className="flex gap-2 justify-start">
            <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-blue-700 to-cyan-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Route className="w-3.5 h-3.5 text-white" />
            </div>
            <div className="bg-white border border-slate-200/80 rounded-2xl rounded-bl-none px-3 py-2 flex items-center gap-2 text-slate-500 shadow-xs">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
              <span className="text-[10px] font-medium text-slate-600">Bot ICONNET sedang menyusun analisis rute...</span>
            </div>
          </div>
        )}
        <div ref={chatMessagesEndRef} />
      </div>

      <div className="p-1.5 border-t border-slate-200/70 bg-white shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1 whitespace-nowrap pb-0.5">
          {quickPrompts.map((qp, qIdx) => (
            <button
              key={qIdx}
              onClick={() => onSendChat(qp.prompt)}
              disabled={chatLoading || selectedHexes.length === 0 || botConfigured === false}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-800 border border-slate-200 text-[10px] font-semibold text-slate-700 transition-all shrink-0 active:scale-95 disabled:opacity-40"
            >
              <span>{qp.label}</span>
              <ArrowUpRight className="w-2.5 h-2.5 text-blue-600" />
            </button>
          ))}
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSendChat();
        }}
        className="p-2 bg-white border-t border-slate-200 flex items-center gap-1.5 shrink-0"
      >
        <input
          type="text"
          placeholder={
            botConfigured === false
              ? 'Bot AI nonaktif (gunakan tombol Gambar Rute di atas)...'
              : selectedHexes.length > 0
              ? `Tanya seputar rute canvassing di ${selectedHexes.length} hexagon ini...`
              : 'Pilih hexagon di peta terlebih dahulu...'
          }
          value={chatInput}
          onChange={(e) => onChangeChatInput(e.target.value)}
          disabled={chatLoading || botConfigured === false}
          className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-blue-500 focus:bg-white text-slate-800 transition-all placeholder:text-slate-400 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={chatLoading || !chatInput.trim() || botConfigured === false}
          className="p-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white shadow-xs transition-all shrink-0"
          aria-label="Kirim"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
}
