import { OBJECT_TYPES, getObjectType, lengthFieldValue, unitSuffix, type DeviceObject, type MediaRef, type Mount, type RoomDesign } from "@signal/core";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { useRef, useState } from "react";
import { Alert, Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { formatDuration, keepRecording, pickMedia, useMediaSource } from "../lib/media";
import { defaultObjectName, isDefaultName } from "../lib/surveyOps";
import { colors, mono, radius, sans, size, space, themed, type, weight } from "../theme";
import { lengthExample, lengthHelp, lengthKeyboard, phoneUnit, readLength } from "../lib/units";
import { Icon } from "./Icon";
import { Button, Field, Input, SectionLabel, Select, Sheet, type Clear } from "./ui";

const MOUNTS: { value: Mount; label: string }[] = [
  { value: "wall", label: "Wall" },
  { value: "ceiling", label: "Ceiling" },
  { value: "floor", label: "Floor" },
  { value: "table", label: "Table" },
  { value: "other", label: "Other" },
];

const TYPE_OPTIONS = OBJECT_TYPES.filter((t) => t.group !== "rack").map((t) => ({ value: t.key, label: t.label }));

/** Object details: label, type, mount, height, notes, photos, voice notes and video. */
export function ObjectSheet({
  visible,
  object,
  design,
  roomId,
  onSave,
  onClose,
  onClear,
}: {
  visible: boolean;
  onClear?: (c: Clear) => void;
  object: DeviceObject | undefined;
  design: RoomDesign;
  roomId: string;
  onSave: (o: DeviceObject) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<DeviceObject | undefined>(object);
  const [height, setHeight] = useState("");
  const [source, setSource] = useState<"photo" | "video" | null>(null);
  const pending = useRef<{ kind: "photo" | "video"; from: "camera" | "library" } | null>(null);
  const unit = phoneUnit(design);
  // Reset the form each time the sheet opens (adjusting state during render).
  const [openedFor, setOpenedFor] = useState<DeviceObject | undefined | null>(null);
  if (visible && openedFor !== object) {
    setOpenedFor(object);
    setDraft(object);
    setHeight(object?.heightAffMm ? lengthFieldValue(object.heightAffMm, unit) : "");
  } else if (!visible && openedFor !== null) {
    setOpenedFor(null);
  }

  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, directory: "document" });
  const rec = useAudioRecorderState(recorder);

  if (!draft) return null;
  const area = draft.placement.kind === "area" ? design.areas.find((a) => a.id === (draft.placement as { areaId: string }).areaId) : undefined;
  const set = (patch: Partial<DeviceObject>) => setDraft({ ...draft, ...patch });
  const addMedia = (m: MediaRef[]) => setDraft((d) => (d ? { ...d, media: [...d.media, ...m] } : d));
  const removeMedia = (id: string) => setDraft((d) => (d ? { ...d, media: d.media.filter((m) => m.id !== id) } : d));

  const photos = draft.media.filter((m) => m.kind === "photo");
  const audio = draft.media.filter((m) => m.kind === "audio");
  const videos = draft.media.filter((m) => m.kind === "video");

  const capture = async (kind: "photo" | "video", from: "camera" | "library") => {
    const res = await pickMedia(kind, from, roomId).catch((e: unknown) => {
      Alert.alert(kind === "video" ? "Couldn't add the video" : "Couldn't add the photo", "Try again.");
      throw e; // still reported
    });
    if ("error" in res) Alert.alert("Permission needed", res.error);
    else addMedia(res);
  };
  // iOS won't show the camera or photo picker while the "Add photo" sheet is
  // still sliding away (the picker silently never opens), so on iOS the pick
  // waits for the sheet to finish closing.
  const choose = (from: "camera" | "library") => {
    const kind = source!;
    setSource(null);
    if (Platform.OS === "ios") pending.current = { kind, from };
    else void capture(kind, from);
  };
  const afterSourceSheet = () => {
    const p = pending.current;
    pending.current = null;
    if (p) void capture(p.kind, p.from);
  };

  const toggleRecording = async () => {
    if (rec.isRecording) {
      await recorder.stop();
      if (recorder.uri) addMedia([await keepRecording(recorder.uri, roomId, audio.length + 1, rec.durationMillis / 1000)]);
      return;
    }
    const perm = await AudioModule.requestRecordingPermissionsAsync();
    if (!perm.granted) return Alert.alert("Permission needed", "Microphone access is needed to record voice notes.");
    try {
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (e) {
      Alert.alert("Couldn't start recording", "Another app may be using the microphone. Try again.");
      throw e; // still reported
    }
  };

  const save = () => {
    const heightAffMm = readLength(height, unit, object?.heightAffMm);
    if (heightAffMm === null) return Alert.alert("Check the height", lengthHelp(unit));
    onSave({ ...draft, name: draft.name.trim() || defaultObjectName(design, draft.objectType, draft.id), heightAffMm });
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      beside
      onClear={onClear}
      // Leaves the top third of the screen for the canvas, so the object stays in sight.
      maxHeight="64%"
      header={
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: space[3] }}>
          <Icon name={draft.mount === "floor" ? "floorObj" : draft.mount === "wall" ? "wallObj" : "ceilingObj"} size={30} color={colors.textMuted} />
          <View style={{ flex: 1 }}>
            <Text style={st.name} numberOfLines={1}>
              {getObjectType(draft.objectType)?.label ?? draft.name}
            </Text>
            <Text style={st.ref}>
              {draft.ref}
              {area ? ` · ${area.name}` : draft.placement.kind === "rack" ? "" : " · Room (no area)"}
            </Text>
          </View>
        </View>
      }
      footer={
        <>
          <Button label="Cancel" kind="secondary" onPress={onClose} style={{ flex: 1 }} />
          <Button label="Save" onPress={save} style={{ flex: 1 }} />
        </>
      }
    >
      <Field label="Label">
        <Input value={draft.name} onChangeText={(name) => set({ name })} placeholder={defaultObjectName(design, draft.objectType, draft.id)} selectTextOnFocus clearButtonMode="while-editing" />
      </Field>
      <View style={{ flexDirection: "row", gap: space[3] }}>
        <Field label="Type">
          <Select
            title="Type"
            value={draft.objectType}
            options={TYPE_OPTIONS}
            onChange={(objectType) => {
              // Keep a name someone typed; rename one the app made up ("Wall object 2" → "Projector 1").
              const auto = !draft.name.trim() || isDefaultName(draft.name, getObjectType(draft.objectType)?.label ?? "Object");
              set({ objectType, name: auto ? defaultObjectName(design, objectType, draft.id) : draft.name });
            }}
          />
        </Field>
        <Field label="Mount">
          <Select title="Mount" value={draft.mount} options={MOUNTS} onChange={(mount) => set({ mount })} />
        </Field>
      </View>
      <Field label={`Height AFF (${unitSuffix(unit)})`}>
        <Input value={height} onChangeText={setHeight} keyboardType={lengthKeyboard(unit)} placeholder={lengthExample(1200, unit)} />
      </Field>
      <Field label="Notes">
        <Input value={draft.notes} onChangeText={(notes) => set({ notes })} multiline placeholder="Mounting, cabling, anything engineering should know" />
      </Field>

      <View style={st.divider} />
      <SectionLabel count={photos.length} action={<AddButton label="Add photo" onPress={() => setSource("photo")} />}>
        Photos
      </SectionLabel>
      <View style={st.thumbs}>
        {photos.map((m) => (
          <Pressable key={m.id} onLongPress={() => removeMedia(m.id)} style={st.thumb} accessibilityLabel={`${m.name}. Long press to remove`}>
            <Thumb media={m} roomId={roomId} />
          </Pressable>
        ))}
        <Pressable onPress={() => setSource("photo")} style={[st.thumb, st.addThumb]} accessibilityLabel="Add photo">
          <Icon name="plus" size={20} color={colors.textMuted} />
        </Pressable>
      </View>

      <SectionLabel count={audio.length} action={<AddButton label={rec.isRecording ? "Stop recording" : "Record voice note"} recording={rec.isRecording} onPress={toggleRecording} />}>
        Audio
      </SectionLabel>
      {rec.isRecording && <Text style={st.recording}>Recording… {formatDuration(rec.durationMillis / 1000) || "0:00"}</Text>}
      {audio.map((m) => (
        <AudioRow key={m.id} media={m} roomId={roomId} onRemove={() => removeMedia(m.id)} />
      ))}

      <SectionLabel count={videos.length} action={<AddButton label="Add video" onPress={() => setSource("video")} />}>
        Video
      </SectionLabel>
      {videos.length === 0 ? (
        <Text style={st.hint}>No video yet</Text>
      ) : (
        videos.map((m) => (
          <Pressable key={m.id} style={st.file} onLongPress={() => removeMedia(m.id)}>
            <View style={st.fileIcon}>
              <Icon name="video" size={16} color={colors.brand} />
            </View>
            <View style={st.fileText}>
              <Text style={st.fileName} numberOfLines={1} ellipsizeMode="middle">{m.name}</Text>
              <Text style={st.fileMeta}>{formatDuration(m.durationS)}</Text>
            </View>
          </Pressable>
        ))
      )}

      <Sheet visible={source !== null} title={source === "video" ? "Add video" : "Add photo"} onClose={() => setSource(null)} onDismiss={afterSourceSheet} maxHeight="40%">
        <View style={{ flexDirection: "row", gap: space[3], marginTop: space[3] }}>
          <Button label="Camera" icon="camera" kind="secondary" onPress={() => choose("camera")} style={{ flex: 1 }} />
          <Button label="Library" icon="copy" kind="secondary" onPress={() => choose("library")} style={{ flex: 1 }} />
        </View>
      </Sheet>
    </Sheet>
  );
}

function AddButton({ label, onPress, recording }: { label: string; onPress: () => void; recording?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[st.add, recording && { backgroundColor: colors.danger }]} accessibilityLabel={label}>
      <Icon name={recording ? "stop" : label.startsWith("Record") ? "mic" : "plus"} size={16} color={colors.onBrand} strokeWidth={2.2} />
    </Pressable>
  );
}

function Thumb({ media, roomId }: { media: MediaRef; roomId: string }) {
  const uri = useMediaSource(roomId, media);
  return uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} /> : null;
}

function AudioRow({ media, roomId, onRemove }: { media: MediaRef; roomId: string; onRemove: () => void }) {
  const player = useAudioPlayer(useMediaSource(roomId, media));
  const status = useAudioPlayerStatus(player);
  const toggle = () => {
    if (status.playing) player.pause();
    else {
      if (status.didJustFinish || (status.duration && status.currentTime >= status.duration)) void player.seekTo(0);
      player.play();
    }
  };
  return (
    <Pressable style={st.file} onLongPress={onRemove}>
      <Pressable onPress={toggle} style={st.fileIcon} accessibilityLabel={status.playing ? "Pause" : "Play"}>
        <Icon name={status.playing ? "stop" : "play"} size={14} color={colors.brand} />
      </Pressable>
      <View style={st.fileText}>
        <Text style={st.fileName} numberOfLines={1} ellipsizeMode="middle">{media.name}</Text>
        <Text style={st.fileMeta}>{formatDuration(media.durationS)}</Text>
      </View>
    </Pressable>
  );
}

const st = themed(() => StyleSheet.create({
  name: { fontFamily: sans, fontSize: type.body, fontWeight: weight.semibold, color: colors.text },
  ref: { fontSize: type.caption, color: colors.textMuted, fontFamily: mono, marginTop: space[1] },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginTop: space[5] },
  thumbs: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  thumb: { width: size["m-tile"], height: size["m-tile"], borderRadius: radius.md, backgroundColor: colors.surfaceSubtle, overflow: "hidden" },
  addThumb: { borderWidth: 1, borderStyle: "dashed", borderColor: colors.textFaint, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" },
  add: { width: size["control-md"], height: size["control-md"], borderRadius: radius.full, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
  file: { flexDirection: "row", alignItems: "center", gap: space[3], backgroundColor: colors.surface, borderRadius: radius.md, padding: space[4], marginBottom: space[3] },
  fileIcon: { width: size["m-icon-btn"], height: size["m-icon-btn"], borderRadius: radius.sm, backgroundColor: colors.brandSoft, alignItems: "center", justifyContent: "center" },
  fileText: { flexShrink: 1 },
  fileName: { fontFamily: sans, fontSize: type.label, color: colors.text },
  fileMeta: { fontSize: type.caption, color: colors.textMuted, fontFamily: mono },
  hint: { color: colors.textFaint, fontFamily: sans, fontSize: type.footnote },
  recording: { color: colors.danger, marginBottom: space[3], fontFamily: mono },
}));
