import { useEffect, useMemo, useRef, useState } from "react";
import { brand } from "../shared/brand";
import { cleanSmsPhone, inviteQrSvg, inviteShareBody, inviteSmsHref } from "../shared/qr";

export function InviteLink({
  url,
  message,
  urlTestId,
  initialPhone = "",
}: {
  url: string;
  message?: string;
  urlTestId?: string;
  initialPhone?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState(initialPhone);
  const frame = useRef<HTMLDivElement>(null);
  const svg = useMemo(() => inviteQrSvg(url), [url]);

  useEffect(() => {
    frame.current?.scrollIntoView({ block: "center" });
  }, [url]);

  useEffect(() => {
    setPhone(initialPhone);
  }, [initialPhone]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setError(null);
    } catch {
      setCopied(false);
      setError("Select the link and copy it.");
    }
  }

  async function share() {
    const body = inviteShareBody(url, message);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: `${brand.name} invite`, text: body, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    window.location.href = inviteSmsHref(url, message, phone);
  }

  const addressed = cleanSmsPhone(phone);

  return (
    <div className="invite-qr" data-testid="invite-qr" ref={frame}>
      <p className="invite-qr-label">Show in person — have them scan with their camera</p>
      <div className="invite-qr-frame" data-testid="invite-qr-frame" dangerouslySetInnerHTML={{ __html: svg }} />
      <label className="field">
        <span>Cell phone number</span>
        <input type="tel" inputMode="tel" autoComplete="tel" placeholder="(352) 555-0199" value={phone} onChange={(event) => setPhone(event.target.value)} />
      </label>
      {addressed ? (
        <>
          <a className="btn btn-primary btn-block" data-testid="text-invite" href={inviteSmsHref(url, message, phone)}>Text invite to {phone.trim()}</a>
          <button className="btn btn-ghost btn-block" type="button" data-testid="share-invite" onClick={share}>Share link</button>
        </>
      ) : (
        <button className="btn btn-primary btn-block" type="button" data-testid="share-invite" onClick={share}>Share / Text link</button>
      )}
      <button className="btn btn-ghost btn-block" type="button" data-testid="copy-invite" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
      <p className="invite-url" data-testid={urlTestId ?? "invite-url"}>{url}</p>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
