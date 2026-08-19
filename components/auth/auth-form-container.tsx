import { cn } from "@/lib/utils";

interface AuthFormContainerProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Standard container for authentication forms to ensure uniform width and centering across the application.
 * Standard width is max-w-md (448px).
 */
export function AuthFormContainer({ children, className }: AuthFormContainerProps) {
  return (
    <div className={cn("mx-auto w-full max-w-md flex-1 flex flex-col justify-center", className)}>
      {children}
    </div>
  );
}
