import { relations } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { OptionStatus, Product, ProductCategory, RoomDesign, SurveyStatus } from "@signal/core";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

/** Catalog. The full product (ports, price…) lives in `data`; key fields are columns for search. */
export const products = pgTable(
  "products",
  {
    id: text("id").primaryKey(),
    sku: text("sku").notNull().unique(),
    brand: text("brand").notNull(),
    model: text("model").notNull(),
    category: text("category").$type<ProductCategory>().notNull(),
    data: jsonb("data").$type<Product>().notNull(),
    ...timestamps,
  },
  (t) => [index("products_category_idx").on(t.category)],
);

export const projects = pgTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(), // "Frankfurt HQ Refit"
  client: text("client").notNull().default(""),
  site: text("site").notNull().default(""), // "North Building · Level 4"
  description: text("description").notNull().default(""),
  ...timestamps,
});

export const rooms = pgTable(
  "rooms",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // "Conference Room 4.02"
    code: text("code").notNull().default(""), // "CR-402"
    description: text("description").notNull().default(""),
    /** The site survey drawn on mobile: sketch, areas, objects and media. */
    survey: jsonb("survey").$type<RoomDesign>().notNull(),
    surveyVersion: integer("survey_version").notNull().default(1),
    surveyStatus: text("survey_status").$type<SurveyStatus>().notNull().default("surveying"),
    surveyedBy: text("surveyed_by").notNull().default(""),
    assignedTo: text("assigned_to").notNull().default(""),
    surveySubmittedAt: timestamp("survey_submitted_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("rooms_project_idx").on(t.projectId)],
);

/**
 * One design option for a room ("Option A · Standard"): a signal flow map
 * derived from the room's survey. Documents are saved whole with an
 * optimistic-lock version, so offline clients sync one document at a time.
 */
export const roomOptions = pgTable(
  "room_options",
  {
    id: text("id").primaryKey(),
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    status: text("status").$type<OptionStatus>().notNull().default("mapping"),
    version: integer("version").notNull().default(1),
    design: jsonb("design").$type<RoomDesign>().notNull(),
    ...timestamps,
  },
  (t) => [index("room_options_room_idx").on(t.roomId)],
);

export const projectsRelations = relations(projects, ({ many }) => ({ rooms: many(rooms) }));
export const roomsRelations = relations(rooms, ({ one, many }) => ({
  project: one(projects, { fields: [rooms.projectId], references: [projects.id] }),
  options: many(roomOptions),
}));
export const roomOptionsRelations = relations(roomOptions, ({ one }) => ({
  room: one(rooms, { fields: [roomOptions.roomId], references: [rooms.id] }),
}));
