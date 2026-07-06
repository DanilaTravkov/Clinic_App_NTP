import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { register } from "@/lib/api";
import { formatError } from "@/shared/lib/errors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(["patient", "doctor", "admin"]),
  roleProvisionKey: z.string().optional(),
});

type RegisterValues = z.infer<typeof schema>;

type RegisterCardProps = {
  onStatus: (value: string, kind?: "info" | "success" | "error") => void;
  onRoleChange?: (role: RegisterValues["role"]) => void;
};

export function RegisterCard({ onStatus, onRoleChange }: RegisterCardProps) {
  const form = useForm<RegisterValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "", role: "patient", roleProvisionKey: "" },
  });

  const role = form.watch("role");

  const mutation = useMutation({
    mutationFn: register,
    onSuccess: () => onStatus("Registration successful.", "success"),
    onError: (err) => onStatus(formatError(err), "error"),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Register</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-2"
          onSubmit={form.handleSubmit((values) => {
            if ((values.role === "doctor" || values.role === "admin") && !values.roleProvisionKey) {
              onStatus("Provision key is required for doctor/admin registration.", "error");
              return;
            }
            mutation.mutate(values);
          })}
        >
          <Label>Email</Label>
          <Input autoComplete="email" {...form.register("email")} />
          <Label>Password</Label>
          <Input type="password" autoComplete="new-password" {...form.register("password")} />
          <Label>Role</Label>
          <select
            className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm"
            {...form.register("role", {
              onChange: (event) => {
                const nextRole = event.target.value as RegisterValues["role"];
                onRoleChange?.(nextRole);
              },
            })}
          >
            <option value="patient">patient</option>
            <option value="doctor">doctor</option>
            <option value="admin">admin</option>
          </select>
          {(role === "doctor" || role === "admin") && (
            <>
              <Label>Role Provision Key</Label>
              <Input placeholder="pk_xxx..." {...form.register("roleProvisionKey")} />
            </>
          )}
          <Button type="submit" className="w-full" disabled={mutation.isPending}>
            Register
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
