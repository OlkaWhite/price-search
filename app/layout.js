import "@fontsource-variable/inter";
import "./globals.css";
import "./terminal.css";
import "./terminal-secondary.css";
import Header from "../components/Header";
import { AuthProvider } from "../components/AuthProvider";

export const metadata = {
  title: "b2bpart.ru",
  description: "Поиск по прайсам"
};

export default function RootLayout({ children }) {
  return (
    <html lang="ru">
      <body>
        <AuthProvider>
          <Header />
          <main>{children}</main>
        </AuthProvider>
      </body>
    </html>
  );
}