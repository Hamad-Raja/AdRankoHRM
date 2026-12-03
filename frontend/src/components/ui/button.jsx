import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva } from "class-variance-authority";

import { cn } from "@/lib/utils";
import {Children, isValidElement} from 'react';
import {Plus,Save,Send,Pencil,FileText,CheckCircle2,Undo2,XCircle,Trash2,Archive,RefreshCw,RotateCcw,X,Download,Upload,ShieldCheck} from 'lucide-react';

// Explicit action presentation only. Defaults (including Payroll and tabs) stay unchanged.
const solid='bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-primary/40';
const edit='border border-primary/25 bg-primary/10 text-primary hover:border-primary/40 hover:bg-primary/20 hover:text-primary';
const neutral='border border-border/90 bg-background text-foreground hover:bg-accent/60 hover:text-foreground';
const warning='border border-warning-foreground/25 bg-warning/40 text-warning-foreground hover:bg-warning/70 hover:text-warning-foreground';
const danger='border border-destructive/30 bg-destructive/5 text-destructive hover:bg-destructive/15 hover:text-destructive focus-visible:ring-destructive/30';
const actionPresentation={create:[solid,Plus],save:[solid,Save],submit:[solid,Send],approve:[solid,CheckCircle2],complete:[solid,CheckCircle2],edit:[edit,Pencil],security:[edit,ShieldCheck],view:['border border-chart-3/20 bg-chart-3/5 text-chart-3 hover:bg-chart-3/10 hover:text-chart-3',FileText],return:[warning,Undo2],reject:[danger,XCircle],delete:[danger,Trash2],archive:[warning,Archive],activate:[edit,CheckCircle2],refresh:[neutral,RefreshCw],reset:[neutral,RotateCcw],cancel:[neutral,X],close:[neutral,X],export:[neutral,Download],download:[neutral,Download],import:[neutral,Upload]};

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center font-semibold whitespace-nowrap transition-all outline-none select-none cursor-pointer focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/30 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        edit: edit,
        view: actionPresentation.view[0],
        default:
          "bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 focus-visible:ring-primary/40",
        outline:
          "border border-border/90 bg-background text-foreground shadow-2xs hover:bg-accent/60 hover:text-foreground hover:border-foreground/20",
        secondary:
          "border border-border/60 bg-secondary text-secondary-foreground shadow-2xs hover:bg-secondary/80",
        ghost:
          "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
        destructive:
          "bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive/90 focus-visible:ring-destructive/40",
        success:
          "bg-emerald-600 text-white shadow-xs hover:bg-emerald-700 focus-visible:ring-emerald-500/40",
        link:
          "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-9 gap-2 px-3.5 py-1.5 text-sm rounded-lg",
        xs:
          "h-7 gap-1 rounded-md px-2 text-xs",
        sm:
          "h-8 gap-1.5 rounded-md px-2.5 text-sm",
        lg:
          "h-10 gap-2 rounded-lg px-4 text-sm",
        xl:
          "h-11 gap-2.5 rounded-lg px-5 text-sm",
        icon: "size-9 rounded-lg",
        "icon-xs": "size-6 rounded-md",
        "icon-sm": "size-8 rounded-md",
        "icon-lg": "size-10 rounded-lg",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

function Button({
  className,
  variant = "default",
  size = "default",
  intent,
  children,
  ...props
}) {
  const presentation=actionPresentation[intent],Icon=presentation?.[1];
  const hasIcon=Children.toArray(children).some(child=>isValidElement(child)&&([true,'true'].includes(child.props['aria-hidden'])||typeof child.type!=='string'));
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }),presentation?.[0])}
      {...props}
    >{Icon&&!hasIcon&&<Icon aria-hidden="true"/>}{children}</ButtonPrimitive>
  );
}

export { Button, buttonVariants };
