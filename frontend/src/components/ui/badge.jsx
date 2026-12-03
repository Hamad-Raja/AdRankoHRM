import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva } from "class-variance-authority";

import { cn } from "@/lib/utils";
import {CheckCircle2,Clock3,MinusCircle,XCircle,ShieldCheck,CalendarDays,LockKeyhole,PauseCircle,Archive,FilePenLine,Undo2,AlertCircle,LogOut} from 'lucide-react';

const tones={success:'border-primary/25 bg-primary/10 text-primary',warning:'border-warning-foreground/25 bg-warning text-warning-foreground',info:'border-chart-3/25 bg-chart-3/10 text-chart-3',danger:'border-destructive/30 bg-destructive/10 text-destructive',neutral:'border-border bg-muted text-muted-foreground'};
const statusIcons={check:CheckCircle2,clock:Clock3,neutral:MinusCircle,rejected:XCircle,finalized:ShieldCheck,scheduled:CalendarDays,disabled:LockKeyhole,suspended:PauseCircle,archived:Archive,draft:FilePenLine,returned:Undo2,alert:AlertCircle,exited:LogOut};

const badgeVariants = cva(
  "group/badge inline-flex h-auto min-h-6 w-fit shrink-0 items-center justify-center gap-1 rounded-4xl border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        secondary:
          "bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
        destructive:
          "bg-destructive/10 text-destructive focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/20",
        outline:
          "border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        ghost:
          "hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
        link:
          "text-primary underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

function Badge({
  className,
  variant = "default",
  render,
  tone,
  icon,
  ...props
}) {
  const Icon=statusIcons[icon];
  return useRender({
    defaultTagName: "span",
    props: mergeProps(
      {
        className: cn(badgeVariants({ variant }), className,tones[tone]),
      },
      {...props,...(Icon?{children:<><Icon aria-hidden="true"/>{props.children}</>}: {})}
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  });
}

export { Badge, badgeVariants };
