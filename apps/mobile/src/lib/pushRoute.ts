/** What a tapped notification carries (see pushMessage on the API). */
export interface PushData {
  notificationId?: string;
  reason?: string;
  projectId?: string;
  optionId?: string;
}

/** Where a tapped notification opens: the flowmap it's about, else its project, else Surveys. */
export function routeFor(data: PushData | null | undefined): string {
  if (data?.optionId) return `/option/${encodeURIComponent(data.optionId)}`;
  if (data?.projectId) return `/project/${encodeURIComponent(data.projectId)}`;
  return "/";
}
