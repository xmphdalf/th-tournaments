import { requireAdminSession } from "@/lib/guards";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdminSession();
  return children;
}
