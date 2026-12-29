"use client";
import { useEffect, useRef, useState } from "react";
import { tileCls, TileIcon, TileText, tileIcon } from "./ui";

// The browser's own speech recognition. It isn't in TypeScript's DOM types.
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

const PROBLEMS: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it for this site in your browser, then try again.",
  "audio-capture": "No microphone was found.",
  network: "The browser's speech service couldn't be reached. Check your connection.",
};

/** Speak a note and get it as text to check. No audio is kept by this app. */
export function VoiceNote({ onText }: { onText: (text: string) => void }) {
  const [recording, setRecording] = useState(false);
  const [hearing, setHearing] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const wanted = useRef(false);

  useEffect(
    () => () => {
      wanted.current = false;
      rec.current?.stop();
    },
    [],
  );

  const stop = () => {
    wanted.current = false;
    rec.current?.stop();
  };

  const start = () => {
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Engine = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Engine) return setProblem("This browser can't turn speech into text. Use Chrome, Edge or Safari, or type the note.");
    setProblem(null);
    const r = new Engine();
    r.lang = "en-NG";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const said = e.results[i][0].transcript.trim();
        if (e.results[i].isFinal) onText(said);
        else interim += `${said} `;
      }
      setHearing(interim);
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      wanted.current = false;
      setProblem(PROBLEMS[e.error] ?? `Recording stopped (${e.error}).`);
    };
    // Browsers stop after a pause. Carry on until the person says stop.
    r.onend = () => {
      setHearing("");
      if (wanted.current) r.start();
      else setRecording(false);
    };
    rec.current = r;
    wanted.current = true;
    r.start();
    setRecording(true);
  };

  return (
    <div>
      <button
        type="button"
        onClick={recording ? stop : start}
        aria-pressed={recording}
        className={`${tileCls} ${recording ? "!border-red-300 !bg-red-50" : ""}`}
      >
        <TileIcon tone={recording ? "bg-red-100 text-red-700" : "bg-stone-100 text-stone-700"}>
          {recording ? <span className="h-3.5 w-3.5 animate-pulse rounded-full bg-red-600" /> : tileIcon("M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4")}
        </TileIcon>
        <TileText
          title={recording ? "Stop recording" : "Record a voice note"}
          hint={recording ? `Listening… ${hearing}` : "Speak, and your words appear below. Your browser's speech service does the listening."}
        />
      </button>
      {problem && <p className="anim-fade-up mt-2 text-xs font-medium text-red-700">{problem}</p>}
    </div>
  );
}
