import { AppShell } from "@/components/AppShell";
import { AppStoreProvider } from "@/lib/store/app-store";

export default function HomePage() {
  return (
    <AppStoreProvider>
      <AppShell />
    </AppStoreProvider>
  );
}
