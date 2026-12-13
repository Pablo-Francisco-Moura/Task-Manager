import { Providers } from "@/components/Providers/Providers";
import { MainScreen } from "@/screens/Main";
import { ThemeProvider } from "@/components/Providers/ThemeProvider";
import ClientI18nProvider from "./ClientI18nProvider";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { workspaceUrl } from "@/utils/workspaceUrl";
import { resolveActiveAccountWorkspace } from "@/server/workspaceRoute";

export default async function HomePage() {
  // Logado: vai direto ao último workspace aberto, sem montar esta tela para redirecionar depois.
  const cookieStore = await cookies();
  const activeWorkspace = await resolveActiveAccountWorkspace({
    get: (name) => cookieStore.get(name)?.value,
  }).catch(() => null);
  if (activeWorkspace) redirect(workspaceUrl(activeWorkspace));

  return (
    <ClientI18nProvider language="pt">
      <ThemeProvider>
        <Providers>
          <MainScreen />
        </Providers>
      </ThemeProvider>
    </ClientI18nProvider>
  );
}
