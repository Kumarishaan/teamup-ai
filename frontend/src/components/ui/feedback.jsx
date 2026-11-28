import { AlertCircle, CheckCircle2, Info, Loader2, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Skeleton({ className, ...props }) {
  return <div className={cn('animate-pulse rounded-md bg-muted', className)} aria-hidden="true" {...props} />;
}

export function Spinner({ className, label = 'Loading' }) {
  return (
    <span role="status" className="inline-flex items-center">
      <Loader2 className={cn('size-4 animate-spin', className)} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

const ALERT_STYLES = {
  info: { icon: Info, cls: 'border-primary/30 bg-primary/5 text-foreground [&>svg]:text-primary' },
  success: { icon: CheckCircle2, cls: 'border-success/30 bg-success/10 text-foreground [&>svg]:text-success' },
  warning: { icon: TriangleAlert, cls: 'border-warning/40 bg-warning/10 text-foreground [&>svg]:text-warning-foreground' },
  error: { icon: AlertCircle, cls: 'border-destructive/30 bg-destructive/8 text-foreground [&>svg]:text-destructive' },
};

export function Alert({ variant = 'info', title, children, className, action }) {
  const { icon: Icon, cls } = ALERT_STYLES[variant];
  return (
    <div role={variant === 'error' ? 'alert' : 'status'} className={cn('flex gap-3 rounded-xl border p-3.5 text-sm', cls, className)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className="font-medium leading-tight">{title}</p>}
        {children && <div className="text-muted-foreground">{children}</div>}
      </div>
      {action}
    </div>
  );
}
