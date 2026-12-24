import { Skeleton } from "@acme/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@acme/ui/table";
import { cn } from "@acme/ui/utils";
import type { ComponentProps, ReactNode } from "react";

const SKELETON_ROW_KEYS = ["one", "two", "three", "four"] as const;

export function PagesTableRow({
  className,
  ...props
}: ComponentProps<typeof TableRow>) {
  return (
    <TableRow
      className={cn(
        "group/pages-row h-12 focus-within:bg-(--row-hover) hover:bg-(--row-hover) data-[active=true]:bg-(--selected)",
        className,
      )}
      {...props}
    />
  );
}

/** Lists pages or folders. The last column holds the actions of each row. */
export function PagesTable({
  label,
  columns: [first, second],
  pending,
  message,
  children,
}: {
  label: string;
  columns: [string, string];
  pending: boolean;
  /** Shown instead of rows, when there are none. */
  message?: string;
  children: ReactNode;
}) {
  return (
    <div className="mt-3.5 overflow-hidden rounded-xs border">
      <Table aria-label={label} className="table-fixed text-[13px]">
        <TableHeader>
          <TableRow className="hover:bg-transparent [&>th]:h-9 [&>th]:text-muted-foreground [&>th]:text-xs">
            <TableHead className="w-3/5 pl-3">{first}</TableHead>
            <TableHead>{second}</TableHead>
            <TableHead className="w-12">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="[&_td:first-child]:pl-3">
          {pending &&
            SKELETON_ROW_KEYS.map((key) => (
              <TableRow key={key} aria-hidden className="h-12">
                <TableCell>
                  <Skeleton className="h-5 w-48 max-w-full" />
                </TableCell>
                <TableCell colSpan={2}>
                  <Skeleton className="h-5 w-20" />
                </TableCell>
              </TableRow>
            ))}
          {children}
          {message && (
            <TableRow className="h-12 hover:bg-transparent">
              <TableCell colSpan={3} className="journl-pages-meta">
                <span role="status">{message}</span>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
