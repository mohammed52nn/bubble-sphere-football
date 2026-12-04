import { CircleUserRound, Heart, LogIn, LogOut } from "lucide-react";
import { Link, useLocation } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuthSession } from "@/hooks/useAuthSession";

export function AccountMenu() {
  const { user, loading, signOut } = useAuthSession();
  const href = useLocation({ select: (location) => location.href });

  if (loading) {
    return <span className="glass-panel h-9 w-9 animate-pulse rounded-full" aria-label="جارٍ تحميل الحساب" />;
  }

  if (!user) {
    return (
      <Link
        to="/auth"
        search={{ redirect: href }}
        aria-label="تسجيل الدخول"
        className="glass-panel flex h-9 w-9 items-center justify-center rounded-full text-silver/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <LogIn className="h-4 w-4" aria-hidden />
      </Link>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="حسابي"
          className="glass-panel flex h-9 w-9 items-center justify-center rounded-full text-silver/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <CircleUserRound className="h-4 w-4" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="truncate text-xs font-normal" style={{ direction: "ltr" }}>
          {user.email ?? "حسابي"}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="cursor-pointer">
          <Link to="/favorites">
            <Heart aria-hidden />
            اللاعبون المفضّلون
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          className="cursor-pointer"
          onSelect={(event) => {
            event.preventDefault();
            void signOut().then(() => toast.success("تم تسجيل الخروج.")).catch(() => toast.error("تعذّر تسجيل الخروج الآن."));
          }}
        >
          <LogOut aria-hidden />
          تسجيل الخروج
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
