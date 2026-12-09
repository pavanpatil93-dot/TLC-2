"use client";

import { useEffect, useRef, useState } from "react";

type VerificationWidget = {
  render: (container: HTMLElement, options: {
    sitekey: string;
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => void;
  }) => string;
  remove: (id: string) => void;
  reset: (id: string) => void;
};

declare global {
  interface Window { turnstile?: VerificationWidget }
}

export function useEnquiryVerification() {
  const siteKey = process.env.NEXT_PUBLIC_TLC_TURNSTILE_SITE_KEY || "";
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<string | undefined>(undefined);
  const [token, setToken] = useState("");
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!siteKey) return;
    let active = true;
    const markUnavailable = () => {
      if (!active) return;
      setToken("");
      setUnavailable(true);
    };
    const render = () => {
      if (!active || !container.current) return;
      if (!window.turnstile) return markUnavailable();
      try {
        widget.current = window.turnstile.render(container.current, {
          sitekey: siteKey,
          callback: (value) => {
            if (!active) return;
            setUnavailable(false);
            setToken(value);
          },
          "expired-callback": () => { if (active) setToken(""); },
          "error-callback": markUnavailable
        });
      } catch {
        markUnavailable();
      }
    };
    let script: HTMLScriptElement | undefined;
    if (window.turnstile) render();
    else {
      script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.onload = render;
      script.onerror = markUnavailable;
      document.head.appendChild(script);
    }
    return () => {
      active = false;
      if (widget.current !== undefined) window.turnstile?.remove(widget.current);
      widget.current = undefined;
      script?.remove();
    };
  }, [siteKey]);

  function reset() {
    setToken("");
    if (widget.current !== undefined) window.turnstile?.reset(widget.current);
  }

  return { configured: Boolean(siteKey), container, token, unavailable, reset };
}
