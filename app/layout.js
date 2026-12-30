import "@fontsource-variable/inter";
import "./globals.css";
import "./terminal.css";
import "./terminal-secondary.css";
import "./theme-preview.css";
import Header from "../components/Header";
import { AuthProvider } from "../components/AuthProvider";

export const metadata = {
  title: "b2bpart.ru",
  description: "Поиск по прайсам"
};

export default function RootLayout({ children }) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{__html: "(function(){try{var v=localStorage.getItem('b2bpart-theme')||localStorage.getItem('b2bpart-theme-preview');if(['dark','pearl','ice','ivory','calm'].includes(v))document.documentElement.dataset.terminalTheme=v;}catch(e){}})();"}} />
      </head>
      <body>
        <AuthProvider>
          <Header />
          <main>{children}</main>
        </AuthProvider>
      </body>
    </html>
  );
}