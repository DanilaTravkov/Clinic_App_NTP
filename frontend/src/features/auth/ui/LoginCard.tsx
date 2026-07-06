import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { UserRole } from "@/entities/session/model/types";
import { login } from "@/lib/api";
import { formatError } from "@/shared/lib/errors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

type LoginValues = z.infer<typeof schema>;

type LoginCardProps = {
  onStatus: (value: string, kind?: "info" | "success" | "error") => void;
  onAuth: (role: UserRole) => void;
};

export function LoginCard({ onStatus, onAuth }: LoginCardProps) {
  const form = useForm<LoginValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });

  const mutation = useMutation({
    mutationFn: login,
    onSuccess: (data) => {
      onAuth(data.role);
      onStatus(`Logged in as ${data.role}.`, "success");
    },
    onError: (err) => onStatus(formatError(err), "error"),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Login</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-2" onSubmit={form.handleSubmit((v) => mutation.mutate(v))}>
          <Label>Email</Label>
          <Input autoComplete="username" {...form.register("email")} />
          <Label>Password</Label>
          <Input type="password" autoComplete="current-password" {...form.register("password")} />
          <Button type="submit" className="w-full" disabled={mutation.isPending}>
            Login
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
