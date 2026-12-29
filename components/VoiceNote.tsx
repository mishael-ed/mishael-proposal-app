"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "./ui";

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
    <div className="space-y-1">
      <Button type="button" variant="secondary" onClick={recording ? stop : start}>
        {recording ? "■ Stop recording" : "● Record a voice note"}
      </Button>
      {recording && <p className="text-xs text-red-700">Listening… {hearing}</p>}
      {problem && <p className="text-xs font-medium text-red-700">{problem}</p>}
      <p className="text-xs text-stone-500">Your words appear in the box below to check. Your browser&apos;s speech service does the listening.</p>
    </div>
  );
}
