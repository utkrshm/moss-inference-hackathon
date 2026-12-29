import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const buttonVariants = cva(
  "inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-control border-2 px-4 font-semibold text-base transition-colors motion-reduce:transition-none",
  {
    variants: {
      variant: {
        default:
          "border-action bg-action text-on-action hover:border-action-strong hover:bg-action-strong",
        outline:
          "border-line bg-surface text-ink hover:border-plan aria-pressed:border-plan aria-pressed:bg-plan-wash aria-pressed:text-plan",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonVariants({ variant }), className)} {...props} />;
}
