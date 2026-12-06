// Isolated regression test: never reads or mutates the production group registry.
import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {
  database,
  admin,
  teacher,
  secret,
} from "./finance/database-fixture.mjs";
import { createEducationRouter } from "../server/finance/education.js";

test("group registry preserves active groups, rejects deleted/orphan groups and cleans stale passwords", async () => {
  const { pool, db } = await database();
  let server;
  try {
    const app = express();
    app.use(express.json());
    app.use(
      createEducationRouter({
        pool,
        secret,
        auth: {
          getUser: async (token) => ({
            data: {
              user: [admin, teacher].includes(token) ? { id: token } : null,
            },
          }),
        },
      }),
    );
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const base = "http://127.0.0.1:" + server.address().port;
    const request = (path, body, actor = admin) =>
      fetch(base + path, {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          ...(actor ? { Authorization: "Bearer " + actor } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    const data = {
      groups: [
        { id: "active", name: "Faol", password: "karam" },
        {
          id: "deleted",
          name: "O‘chirilgan",
          password: "salomustoz",
          deleted: true,
        },
      ],
      students: [],
      attendance: [],
    };
    await db.query("INSERT INTO public.appdata VALUES($1,$2::jsonb)", [
      "teacher1",
      JSON.stringify(data),
    ]);
    assert.equal(
      (
        await request("/registry", {
          action: "sync",
          teacherId: "teacher1",
          groups: data.groups,
        })
      ).status,
      200,
    );
    let registry = await (await request("/registry")).json();
    assert.ok(registry.karam);
    assert.equal(registry.salomustoz, undefined);
    assert.equal(
      (await request("/student-login", { password: "non_existent" }, null))
        .status,
      401,
    );
    const active = await (
      await request("/student-login", { password: "karam" }, null)
    ).json();
    assert.equal(active.groupName, "Faol");
    assert.equal(active.teacherId, "teacher1");
    await db.query(
      "INSERT INTO public.group_passwords VALUES('salomustoz','teacher1','deleted'),('orphan','teacher1','missing')",
    );
    assert.equal(
      (await request("/student-login", { password: "salomustoz" }, null))
        .status,
      403,
    );
    assert.equal(
      (await request("/student-login", { password: "orphan" }, null)).status,
      403,
    );
    assert.equal(
      (
        await request("/registry", {
          action: "sync",
          teacherId: "teacher1",
          groups: data.groups,
        })
      ).status,
      200,
    );
    registry = await (await request("/registry")).json();
    assert.equal(registry.salomustoz, undefined);
    assert.equal(registry.orphan, undefined);
    // An existing password cannot be stolen by a different teacher, even through Admin sync.
    const collision = await request("/registry", {
      action: "register",
      teacherId: "teacher2",
      groupId: "x",
      password: "karam",
    });
    assert.equal(collision.status, 409);
    assert.equal(
      (
        await request(
          "/registry",
          { action: "clear", teacherId: "teacher2" },
          teacher,
        )
      ).status,
      403,
    );
    assert.equal(
      (await request("/registry", { action: "clear", teacherId: "teacher1" }))
        .status,
      200,
    );
    registry = await (await request("/registry")).json();
    assert.deepEqual(registry, {});
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await db.close();
  }
});
