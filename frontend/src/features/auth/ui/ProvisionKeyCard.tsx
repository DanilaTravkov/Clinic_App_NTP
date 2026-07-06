import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { createProvisionKey } from "@/lib/api";
import { formatError } from "@/shared/lib/errors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const schema = z.object({
  bootstrapKey: z.string().min(1),
});

type Values = z.infer<typeof schema>;

type ProvisionKeyCardProps = {
  onStatus: (value: string, kind?: "info" | "success" | "error") => void;
};

export function ProvisionKeyCard({ onStatus }: ProvisionKeyCardProps) {
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { bootstrapKey: "" },
  });

  const mutation = useMutation({
    mutationFn: (values: Values) => createProvisionKey(values.bootstrapKey),
    onSuccess: (data) => onStatus(`Provision key generated: ${data.key}`, "success"),
    onError: (err) => onStatus(formatError(err), "error"),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Generate Role Provision Key</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-2" onSubmit={form.handleSubmit((v) => mutation.mutate(v))}>
          <Label>Bootstrap Key</Label>
          <Input type="password" {...form.register("bootstrapKey")} />
          <Button type="submit" variant="outline" className="w-full" disabled={mutation.isPending}>
            Generate Provision Key
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
