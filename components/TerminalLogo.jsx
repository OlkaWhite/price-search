import Link from "next/link";

export default function TerminalLogo() {
  return <Link href="/" className="terminal-logo" aria-label="b2bpart.ru"><span className="terminal-mark" aria-hidden="true">B<sup>²</sup></span><span className="terminal-logo-text">B2B<span>PART</span><small>ПРОФЕССИОНАЛЬНЫЙ ПОИСК</small></span></Link>;
}

