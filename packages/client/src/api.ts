import type { Issue, OptionStatus, RoomDesign, SurveyStatus } from "@signal/core";
import type { Option, Product, Project, ProjectTree, Room } from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body: unknown,
  ) {
    super(message);
  }
}

/** Thin client for apps/api. Network failures surface as TypeError from fetch. */
export function createApi(baseUrl: string) {
  const base = baseUrl.replace(/\/+$/, "");
  async function call<T>(method: string, path: string, body?: unknown, raw = false): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      if (raw && res.ok) return (await res.text()) as T;
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new ApiError(res.status, (data as { error?: string } | null)?.error ?? res.statusText, data);
      return data as T;
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    health: () => call<{ ok: boolean }>("GET", "/health"),
    products: () => call<Product[]>("GET", "/catalog/products"),
    projects: () => call<Project[]>("GET", "/projects"),
    project: (id: string) => call<ProjectTree>("GET", `/projects/${id}`),
    createRoom: (projectId: string, room: { id: string; name: string; code?: string; surveyedBy?: string }) =>
      call<Room>("POST", `/projects/${projectId}/rooms`, room),
    room: (id: string) => call<Room>("GET", `/rooms/${id}`),
    saveSurvey: (id: string, baseVersion: number, survey: RoomDesign) =>
      call<Room>("PUT", `/rooms/${id}/survey`, { baseVersion, survey }),
    setSurveyStatus: (id: string, status: SurveyStatus) => call<Room>("POST", `/rooms/${id}/survey/status`, { status }),
    option: (id: string) => call<Option>("GET", `/options/${id}`),
    saveDesign: (id: string, baseVersion: number, design: RoomDesign) =>
      call<Option>("PUT", `/options/${id}/design`, { baseVersion, design }),
    createOption: (roomId: string, option: { id?: string; name: string }) => call<Option>("POST", `/rooms/${roomId}/options`, option),
    setOptionStatus: (id: string, status: OptionStatus) => call<Option>("POST", `/options/${id}/status`, { status }),
    issues: (id: string) => call<Issue[]>("GET", `/options/${id}/issues`),
    bomCsv: (id: string) => call<string>("GET", `/options/${id}/bom?format=csv`, undefined, true),
  };
}

export type Api = ReturnType<typeof createApi>;
