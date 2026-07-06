import { useEffect, useRef } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { listMyInvoices, payInvoice } from "@/lib/api";
import { formatError } from "@/shared/lib/errors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type MyInvoicesCardProps = {
  enabled: boolean;
  onStatus: (value: string, kind?: "info" | "success" | "error") => void;
};

export function MyInvoicesCard({ enabled, onStatus }: MyInvoicesCardProps) {
  const lastErrorMessageRef = useRef("");
  const invoicesQuery = useQuery({
    queryKey: ["my-invoices"],
    queryFn: listMyInvoices,
    enabled,
    retry: false,
  });

  const payMutation = useMutation({
    mutationFn: (invoiceId: string) => payInvoice(invoiceId),
    onSuccess: (data) => onStatus(`Invoice paid: ${data.id}`, "success"),
    onError: (err) => onStatus(formatError(err), "error"),
  });

  useEffect(() => {
    if (!invoicesQuery.error) return;
    const msg = formatError(invoicesQuery.error);
    if (msg === lastErrorMessageRef.current) return;
    lastErrorMessageRef.current = msg;
    onStatus(msg, "error");
  }, [invoicesQuery.error, onStatus]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>My Invoices</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {(invoicesQuery.data ?? []).length === 0 ? (
          <p className="text-sm text-mutedForeground">No invoices yet.</p>
        ) : (
          (invoicesQuery.data ?? []).map((invoice) => (
            <div key={invoice.id} className="rounded-md border border-border p-2 text-sm">
              <div>ID: {invoice.id}</div>
              <div>Amount: {invoice.amount}</div>
              <div>Status: {invoice.status}</div>
              {invoice.status !== "paid" ? (
                <Button
                  className="mt-2"
                  size="sm"
                  onClick={() => payMutation.mutate(invoice.id)}
                  disabled={payMutation.isPending}
                >
                  Pay
                </Button>
              ) : null}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
