import { ProjectsPage } from "./pages/ProjectsPage";
import { GalleryPage } from "./pages/GalleryPage";
import { OptionPage } from "./pages/OptionPage";
import { match, useLocation } from "./router";

export function App() {
  const { path } = useLocation();
  let m: Record<string, string> | null;
  if ((m = match("/projects/:id", path))) return <GalleryPage projectId={m.id!} />;
  if ((m = match("/options/:id", path))) return <OptionPage optionId={m.id!} view="map" />;
  if ((m = match("/options/:id/bom", path))) return <OptionPage optionId={m.id!} view="bom" />;
  return <ProjectsPage />;
}
