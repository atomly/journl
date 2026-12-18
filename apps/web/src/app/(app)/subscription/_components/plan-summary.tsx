import { Badge } from "@acme/ui/badge";
import { Card, CardContent } from "@acme/ui/card";
import { Progress, ProgressLabel, ProgressValue } from "@acme/ui/progress";
import type { ReactNode } from "react";
import type { SubscriptionSummary } from "./describe-subscription";

const BADGE_VARIANTS = {
  Active: "default",
  Ending: "outline",
  Paused: "outline",
  "Payment problem": "destructive",
  Trial: "secondary",
} as const;

type PlanSummaryProps = {
  /** The button that changes the plan. */
  children?: ReactNode;
  /** The state of a paid plan. */
  label?: SubscriptionSummary["label"];
  /** What happens next. */
  message: string;
  name: string;
  price?: string;
  usage: {
    /** Share of the allowance that is used, from 0 to 100. */
    percent: number;
    /** When the allowance starts again. */
    resetsOn: string | null;
  };
};

/** Someone's plan on one card: what they have, what happens next, and what they used. */
export function PlanSummary({
  children,
  label,
  message,
  name,
  price,
  usage,
}: PlanSummaryProps) {
  return (
    <Card className="rounded-xl shadow-none">
      <CardContent className="space-y-8">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="font-semibold text-3xl text-foreground">{name}</h2>
            {label && <Badge variant={BADGE_VARIANTS[label]}>{label}</Badge>}
          </div>
          {price && <p className="text-foreground text-lg">{price}</p>}
          <p className="text-muted-foreground">{message}</p>
        </div>

        <div className="space-y-2">
          <Progress value={usage.percent}>
            <ProgressLabel>AI usage</ProgressLabel>
            <ProgressValue />
          </Progress>
          {usage.resetsOn && (
            <p className="text-muted-foreground text-sm">
              Resets on {usage.resetsOn}
            </p>
          )}
        </div>

        {children}
      </CardContent>
    </Card>
  );
}
