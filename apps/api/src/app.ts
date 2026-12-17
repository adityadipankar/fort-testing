import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import {
  OptionStatus,
  SurveyStatus,
  OBJECT_TYPES,
  ProductCategory,
  RoomDesign,
  bomToCsv,
  generateBom,
  productLookup,
  validateDesign,
} from "@signal/core";
import {
  ConflictError,
  InvalidTransitionError,
  NotFoundError,
  createOption,
  createProject,
  createRoom,
  getOption,
  getProjectTree,
  getRoom,
  saveSurvey,
  setOptionStatus,
  setSurveyStatus,
  listProducts,
  listProjects,
  saveDesign,
  type Db,
} from "@signal/db";

const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 16)}`;

const ProjectInput = z.object({
  name: z.string().min(1),
  client: z.string().optional(),
  site: z.string().optional(),
  description: z.string().optional(),
});
const RoomInput = z.object({
  name: z.string().min(1),
  code: z.string().optional(),
  description: z.string().optional(),
  surveyedBy: z.string().optional(),
  assignedTo: z.string().optional(),
});
const SaveSurveyInput = z.object({ baseVersion: z.number().int().positive(), survey: RoomDesign });
const SurveyStatusInput = z.object({ status: SurveyStatus });
const OptionInput = z.object({ name: z.string().min(1) });
const SaveDesignInput = z.object({ baseVersion: z.number().int().positive(), design: RoomDesign });
const OptionStatusInput = z.object({ status: OptionStatus });

async function body<T extends z.ZodType>(c: { req: { json: () => Promise<unknown> } }, schema: T): Promise<z.infer<T>> {
  const raw = await c.req.json().catch(() => {
    throw new HTTPException(400, { message: "Body must be JSON" });
  });
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HTTPException(400, { message: z.prettifyError(parsed.error) });
  return parsed.data;
}

/**
 * HTTP API for the survey app and the signal mapping web app.
 * Authentication is not wired yet; it is added before anything is deployed.
 */
export function createApp(db: Db) {
  const app = new Hono();

  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    if (err instanceof NotFoundError) return c.json({ error: err.message }, 404);
    if (err instanceof ConflictError)
      return c.json({ error: err.message, currentVersion: err.currentVersion }, 409);
    if (err instanceof InvalidTransitionError) return c.json({ error: err.message }, 422);
    console.error(err);
    return c.json({ error: "Internal error" }, 500);
  });

  app.get("/health", (c) => c.json({ ok: true }));

  // Catalog
  app.get("/catalog/object-types", (c) => c.json(OBJECT_TYPES));
  app.get("/catalog/products", async (c) => {
    const category = c.req.query("category");
    const parsed = category ? ProductCategory.safeParse(category) : undefined;
    if (parsed && !parsed.success) throw new HTTPException(400, { message: `Unknown category ${category}` });
    return c.json(await listProducts(db, { category: parsed?.data }));
  });

  // Projects, rooms, options
  app.get("/projects", async (c) => c.json(await listProjects(db)));
  app.post("/projects", async (c) => {
    const input = await body(c, ProjectInput);
    return c.json(await createProject(db, { id: newId("prj"), ...input }), 201);
  });
  app.get("/projects/:id", async (c) =>
    c.json(await getProjectTree(db, c.req.param("id"), productLookup(await listProducts(db)))),
  );
  app.post("/projects/:id/rooms", async (c) => {
    const input = await body(c, RoomInput);
    return c.json(await createRoom(db, { id: newId("rm"), projectId: c.req.param("id"), ...input }), 201);
  });
  // Room survey (drawn on mobile)
  app.get("/rooms/:id", async (c) => c.json(await getRoom(db, c.req.param("id"))));
  app.put("/rooms/:id/survey", async (c) => {
    const { baseVersion, survey } = await body(c, SaveSurveyInput);
    return c.json(await saveSurvey(db, c.req.param("id"), baseVersion, survey));
  });
  app.post("/rooms/:id/survey/status", async (c) => {
    const { status } = await body(c, SurveyStatusInput);
    return c.json(await setSurveyStatus(db, c.req.param("id"), status));
  });

  // Options: signal flow maps derived from the survey
  app.post("/rooms/:id/options", async (c) => {
    const input = await body(c, OptionInput);
    return c.json(await createOption(db, { id: newId("opt"), roomId: c.req.param("id"), ...input }), 201);
  });

  // Option design documents
  app.get("/options/:id", async (c) => c.json(await getOption(db, c.req.param("id"))));
  app.put("/options/:id/design", async (c) => {
    const { baseVersion, design } = await body(c, SaveDesignInput);
    return c.json(await saveDesign(db, c.req.param("id"), baseVersion, design));
  });
  app.post("/options/:id/status", async (c) => {
    const { status } = await body(c, OptionStatusInput);
    return c.json(await setOptionStatus(db, c.req.param("id"), status));
  });

  // Derived views
  app.get("/options/:id/bom", async (c) => {
    const [option, catalog] = await Promise.all([getOption(db, c.req.param("id")), listProducts(db)]);
    const bom = generateBom(option.design, productLookup(catalog));
    if (c.req.query("format") === "csv") {
      c.header("Content-Type", "text/csv; charset=utf-8");
      c.header("Content-Disposition", `attachment; filename="bom-${option.id}.csv"`);
      return c.body(bomToCsv(bom));
    }
    return c.json(bom);
  });
  app.get("/options/:id/issues", async (c) => {
    const [option, catalog] = await Promise.all([getOption(db, c.req.param("id")), listProducts(db)]);
    return c.json(validateDesign(option.design, productLookup(catalog)));
  });

  return app;
}
