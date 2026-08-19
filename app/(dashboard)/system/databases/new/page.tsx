"use client";

import { useState } from "react";
import { gql, useMutation } from "@apollo/client";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/components/providers/i18n-provider";

const CREATE_DB_CONNECTION = gql`
  mutation CreateDbConnection($input: CreateDbConnectionInput!) {
    createDbConnection(input: $input) {
      id
      name
    }
  }
`;

export default function NewDatabaseConnectionPage() {
  const router = useRouter();
  const { translate } = useI18n();
  const [createConnection, { loading }] = useMutation(CREATE_DB_CONNECTION);

  const [form, setForm] = useState({
    name: "",
    engine: "POSTGRESQL",
    host: "",
    port: 5432,
    database: "",
    username: "",
    password: "",
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const { data } = await createConnection({
        variables: {
          input: {
            ...form,
            isReadOnly: false,
          },
        },
      });

      if (data?.createDbConnection) {
        toast.success(translate("databaseConnectionDialog.messages.createSuccess"));
        router.push(`/system/databases/${data.createDbConnection.id}`);
      }
    } catch (err: any) {
      toast.error(err.message || translate("databaseConnectionDialog.messages.createError"));
    }
  }

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <Card className="max-w-xl mx-auto">
        <CardHeader>
          <CardTitle>{translate("databaseConnectionDialog.newTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div className="space-y-1">
              <Label htmlFor="name">{translate("databaseConnectionDialog.nameLabel")}</Label>
              <Input
                id="name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                placeholder="e.g. Production DB"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="engine">{translate("databaseConnectionDialog.engineLabel")}</Label>
                <Input id="engine" value={form.engine} readOnly className="bg-muted" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="host">{translate("databaseConnectionDialog.hostLabel")}</Label>
                <Input
                  id="host"
                  value={form.host}
                  onChange={(e) => setForm({ ...form, host: e.target.value })}
                  required
                  placeholder="localhost"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="port">{translate("databaseConnectionDialog.portLabel")}</Label>
                <Input
                  id="port"
                  type="number"
                  value={form.port}
                  onChange={(e) =>
                    setForm({ ...form, port: Number(e.target.value) || 0 })
                  }
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="database">{translate("databaseConnectionDialog.databaseLabel")}</Label>
                <Input
                  id="database"
                  value={form.database}
                  onChange={(e) => setForm({ ...form, database: e.target.value })}
                  required
                  placeholder="my_database"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="username">{translate("databaseConnectionDialog.usernameLabel")}</Label>
                <Input
                  id="username"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  required
                  placeholder="postgres"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="password">{translate("databaseConnectionDialog.passwordLabel")}</Label>
                <Input
                  id="password"
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="••••••••"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push("/system/databases")}
              >
                {translate("databaseConnectionDialog.cancel")}
              </Button>
              <Button type="submit" disabled={loading}>
                {loading ? translate("databaseConnectionDialog.saving") : translate("databaseConnectionDialog.save")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
