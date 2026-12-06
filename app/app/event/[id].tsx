// Івент (референс — сторінка івенту Luma): велика обкладинка, назва, хост, час; плитки дій (Register / Interested /
// Share / More); секції Location (карта), Host, «N Going», About; Register закріплена внизу і відкриває шторку реєстрації.
import { Ionicons } from "@expo/vector-icons";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState, type ReactNode } from "react";
import { Animated, Linking, Modal, Platform, Pressable, ScrollView, Share, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnnouncementCard, HostsRow } from "../../src/announcements";
import { askToSignIn } from "../../src/authGate";
import { ApiError, deleteEvent, getEvent, getMyProfile, rsvpEvent } from "../../src/api";
import { CoverGlow, EventCover } from "../../src/EventCard";
import { EventsMap } from "../../src/EventsMap";
import { VISIBILITY, capacityState, category, cityName, dayLabel, directionsUrl, feeLabel, monthDay, relativeDay, timeRange, tzAbbr } from "../../src/events";
import { t, tn, tc } from "../../src/i18n";
import { Avatar, AvatarStack, PersonRow } from "../../src/people";
import { SheetModal, useSwipeDown } from "../../src/Sheet";
import { useSession } from "../../src/supabase";
import { toast } from "../../src/toast";
import type { EventDetail, Profile } from "../../src/types";
import { Button, ErrorBox, IconButton, Loading, colors, confirmAction, fonts, isDark, styles, type IconName } from "../../src/ui";

type Rsvp = "going" | "interested" | "declined" | "none";

/** «Tomorrow, Dec 3, 6:00 – 9:00 PM CET». */
function whenLine(e: EventDetail): string {
  const rel = relativeDay(e.starts_at, e.city);
  const date = rel ? `${rel}, ${monthDay(e.starts_at, e.city)}` : dayLabel(e.starts_at, e.city);
  const tz = tzAbbr(e.starts_at, e.city);
  return `${date}, ${timeRange(e)}${tz ? ` ${tz}` : ""}`;
}

/** «Anna, Max, Gary and 3 more». */
function namesLine(people: Profile[], total: number): string {
  const names = people.slice(0, 3).map((p) => p.display_name);
  const more = total - names.length;
  if (more <= 0) return names.length > 1 ? t("{names} and {last}", { names: names.slice(0, -1).join(", "), last: names[names.length - 1] }) : (names[0] ?? "");
  return tn(more, "{names} and {n} more", "{names} and {n} more", { names: names.join(", ") });
}

function Tile({ icon, label, onPress, primary, active, loading }: { icon: IconName; label: string; onPress: () => void; primary?: boolean; active?: boolean; loading?: boolean }) {
  const bg = primary ? (isDark ? "#FFFFFF" : colors.hero) : active ? colors.creamSoft : colors.surface;
  const fg = primary ? (isDark ? "#122F5F" : "#FFFFFF") : active ? colors.goldDark : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      accessibilityRole="button"
      style={({ pressed }) => [
        { flex: 1, alignItems: "center", gap: 6, paddingVertical: 12, borderRadius: 16, backgroundColor: bg, borderWidth: primary ? 0 : 1, borderColor: colors.border },
        (pressed || loading) && { opacity: 0.7 },
      ]}
    >
      <Ionicons name={icon} size={20} color={fg} />
      <Text style={{ color: fg, fontFamily: fonts.bold, fontSize: 13 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
        {label}
      </Text>
    </Pressable>
  );
}

function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        <Text style={{ color: colors.muted, fontFamily: fonts.semibold, fontSize: 15 }}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession();
  const insets = useSafeAreaInsets();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [me, setMe] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false); // 404: повтор не допоможе — пропонуємо інші івенти
  const [busy, setBusy] = useState<Rsvp | "delete" | null>(null);
  const [register, setRegister] = useState(false);
  const [more, setMore] = useState(false);
  const moreSwipe = useSwipeDown(more, () => setMore(false));
  const [allGuests, setAllGuests] = useState(false);

  const load = useCallback(() => {
    setError(null);
    getEvent(id).then(setEvent, (e) => {
      const gone = e instanceof ApiError && e.status === 404;
      setMissing(gone);
      setError(gone ? t("This event doesn't exist or is private.") : t("Couldn't load the event."));
    });
    if (session) getMyProfile().then(setMe, () => undefined);
  }, [id, session]);
  useFocusEffect(load);

  function needAccount(): boolean {
    if (session) return false;
    askToSignIn("rsvp");
    return true;
  }

  async function rsvp(status: Rsvp, done?: string) {
    if (needAccount()) return;
    setBusy(status);
    try {
      setEvent(await rsvpEvent(id, status));
      if (done) toast(done);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t("Couldn't save your RSVP."));
    } finally {
      setBusy(null);
    }
  }

  async function share() {
    if (!event) return;
    const city = cityName(event.city);
    const text = t("{title}\n{when}\n{place}\n\nJoin me on Mintbinder!", {
      title: event.title,
      when: whenLine(event),
      place: event.venue ? `${event.venue}, ${city}` : city,
    });
    try {
      if (Platform.OS === "web") {
        const nav = navigator as Navigator & { share?: (d: { title: string; text: string }) => Promise<void> };
        if (nav.share) await nav.share({ title: event.title, text });
        else {
          await navigator.clipboard.writeText(text);
          toast(t("Event details copied"));
        }
      } else await Share.share({ message: text, title: event.title });
    } catch {
      // людина закрила вікно «Поділитися» — це не помилка
    }
  }

  async function remove() {
    setMore(false);
    if (!(await confirmAction(t("Delete event?"), t("Guests won't see it anymore. This can't be undone."), t("Delete")))) return;
    setBusy("delete");
    try {
      await deleteEvent(id);
      toast(t("Event deleted"));
      router.back();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t("Couldn't delete the event."));
      setBusy(null);
    }
  }

  if (error) {
    return (
      <View style={[styles.screen, styles.content]}>
        <ErrorBox message={error} onRetry={missing ? undefined : load} />
        {missing && <Button title={t("See all events")} variant="secondary" icon="calendar" onPress={() => router.replace("/events")} />}
      </View>
    );
  }
  if (!event) return <Loading label={t("Loading event…")} />;

  const cat = category(event.category);
  const vis = VISIBILITY.find((v) => v.value === event.visibility);
  const cap = capacityState(event);
  const going = event.my_status === "going";
  // Старий бекенд без hosts — показуємо головного хоста.
  const hosts = event.hosts?.length ? event.hosts : [event.host];
  const hostHandles = new Set(hosts.map((h) => h.handle));
  const guests = event.going.filter((p) => !hostHandles.has(p.handle));
  const spotsLeft = event.capacity ? Math.max(0, event.capacity - event.going_count) : null;
  const showBar = !event.is_host;
  // «{name} invited you»: ім'я жирним, тож ділимо перекладене речення навколо {name}.
  const invitedYou = t("{name} invited you").split("{name}");

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: "" }} />
      <ScrollView contentContainerStyle={[styles.content, { gap: 18, paddingBottom: showBar ? 120 : 40 }]}>
        <CoverGlow cover={event.cover} />
        <View style={{ borderRadius: 22, overflow: "hidden" }}>
          <EventCover cover={event.cover} cat={event.category} big style={{ aspectRatio: 1.15, width: "100%" }} />
          <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, paddingVertical: 9, backgroundColor: "rgba(0,0,0,0.28)", position: "absolute", left: 0, right: 0, bottom: 0 }}>
            <Ionicons name={cat.icon} size={14} color="#FFFFFF" />
            <Text style={{ color: "#FFFFFF", fontFamily: fonts.bold, fontSize: 13 }}>
              {t("{category} in {city}", { category: t(cat.label), city: cityName(event.city) })}
            </Text>
            {vis && vis.value !== "public" ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginLeft: 6 }}>
                <Ionicons name={vis.icon} size={12} color="#FFFFFF" />
                <Text style={{ color: "#FFFFFF", fontFamily: fonts.bold, fontSize: 13 }}>{t(vis.label)}</Text>
              </View>
            ) : null}
          </View>
        </View>

        <View style={{ gap: 6 }}>
          <Text style={[styles.h1, { fontSize: 30, lineHeight: 36 }]}>{event.title}</Text>
          <Pressable onPress={() => router.push(`/user/${event.host.handle}`)} style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" }}>
            <Avatar person={event.host} size={22} />
            <Text style={[styles.muted, { fontSize: 16 }]}>{event.host.display_name}</Text>
            <Ionicons name="chevron-forward" size={15} color={colors.faint} />
          </Pressable>
          <Text style={[styles.muted, { fontSize: 16 }]}>{whenLine(event)}</Text>
          {cap && <Text style={{ color: cap === "full" ? colors.down : colors.goldDark, fontFamily: fonts.bold }}>{cap === "full" ? t("This event is full") : tn(spotsLeft ?? 0, "Almost full, {n} spot left", "Almost full, {n} spots left")}</Text>}
        </View>

        {event.invited_by && event.my_status === "invited" && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 16, backgroundColor: colors.blueSoft }}>
            <Avatar person={event.invited_by} size={30} />
            <Text style={[styles.body, { flex: 1 }]}>
              {invitedYou[0]}
              <Text style={{ fontFamily: fonts.extrabold }}>{event.invited_by.display_name}</Text>
              {invitedYou[1]}
            </Text>
          </View>
        )}

        {event.is_host ? (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Tile icon="create-outline" label={tc("tile", "Edit")} primary onPress={() => router.push(`/event/edit/${event.id}`)} />
            <Tile icon="person-add-outline" label={t("Invite")} onPress={() => router.push(`/event/invite/${event.id}`)} />
            <Tile icon="share-outline" label={t("Share")} onPress={share} />
            <Tile icon="trash-outline" label={t("Delete")} loading={busy === "delete"} onPress={remove} />
          </View>
        ) : (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Tile
              icon={going ? "checkmark-circle" : "ticket"}
              label={going ? t("Going") : tc("tile", "Register")}
              primary
              loading={busy === "going"}
              onPress={() => (needAccount() ? undefined : setRegister(true))}
            />
            <Tile
              icon={event.my_status === "interested" ? "star" : "star-outline"}
              label={t("Interested")}
              active={event.my_status === "interested"}
              loading={busy === "interested"}
              onPress={() => rsvp(event.my_status === "interested" ? "none" : "interested", event.my_status === "interested" ? undefined : t("Saved to Interested"))}
            />
            <Tile icon="share-outline" label={t("Share")} onPress={share} />
            <Tile icon="ellipsis-horizontal" label={t("More")} onPress={() => setMore(true)} />
          </View>
        )}

        <Section title={t("Location")}>
          <View style={{ gap: 2 }}>
            <Text style={[styles.body, { fontFamily: fonts.bold, fontSize: 17 }]}>{event.venue ?? cityName(event.city)}</Text>
            <Text style={styles.muted}>{[event.address, cityName(event.city)].filter(Boolean).join(", ")}</Text>
          </View>
          <EventsMap pins={[{ id: event.id, lat: event.lat, lng: event.lng, color: cat.color, title: event.title }]} zoom={15} style={{ height: 170 }} />
          <Pressable onPress={() => Linking.openURL(directionsUrl(event))} style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" }}>
            <Ionicons name="navigate-outline" size={16} color={colors.navy} />
            <Text style={{ color: colors.navy, fontFamily: fonts.bold }}>{t("Get directions")}</Text>
          </Pressable>
        </Section>

        <Section
          title={hosts.length > 1 ? t("Hosts") : t("Host")}
          right={
            event.is_host ? (
              <Text onPress={() => router.push(`/event/cohosts/${event.id}`)} style={{ color: colors.navy, fontFamily: fonts.bold }}>
                {t("Add co-host")}
              </Text>
            ) : undefined
          }
        >
          {hosts.length > 2 ? (
            <HostsRow hosts={hosts} />
          ) : (
            <View>
              {hosts.map((h, i) => (
                <PersonRow key={h.handle} person={h} last={i === hosts.length - 1} />
              ))}
            </View>
          )}
        </Section>

        <Section
          title={tn(event.going_count, "{n} Going", "{n} Going")}
          right={
            event.can_invite && !event.is_host ? (
              <Text onPress={() => router.push(`/event/invite/${event.id}`)} style={{ color: colors.navy, fontFamily: fonts.bold }}>
                {t("Invite friends")}
              </Text>
            ) : undefined
          }
        >
          {event.going.length === 0 ? (
            <Text style={styles.muted}>{t("No one yet. Be the first!")}</Text>
          ) : (
            <Pressable onPress={() => setAllGuests((v) => !v)} style={{ gap: 8 }}>
              <AvatarStack people={event.going} total={event.going_count} size={34} />
              <Text style={styles.body}>{namesLine(event.going, event.going_count)}</Text>
              {guests.length > 0 && <Text style={{ color: colors.navy, fontFamily: fonts.bold }}>{allGuests ? t("Hide guest list") : t("See guest list")}</Text>}
            </Pressable>
          )}
          {allGuests && (
            <View style={[styles.listGroup]}>
              {guests.map((p, i) => (
                <PersonRow key={p.handle} person={p} last={i === guests.length - 1} />
              ))}
            </View>
          )}
        </Section>

        {event.announcements_count > 0 || event.can_announce ? (
          <Section
            title={event.announcements_count > 0 ? tn(event.announcements_count, "{n} Announcement", "{n} Announcements") : t("Announcements")}
            right={
              event.announcements_count > 1 ? (
                <Pressable onPress={() => router.push(`/event/announcements/${event.id}`)} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
                  <Text style={{ color: colors.navy, fontFamily: fonts.bold }}>{t("View All")}</Text>
                  <Ionicons name="chevron-forward" size={15} color={colors.navy} />
                </Pressable>
              ) : undefined
            }
          >
            {event.announcements[0] ? (
              <AnnouncementCard item={event.announcements[0]} preview onPress={() => router.push(`/event/announcements/${event.id}`)} />
            ) : (
              <Text style={styles.muted}>{t("Share updates with your guests: schedule changes, what to bring, prizes.")}</Text>
            )}
            {event.can_announce && (
              <Pressable onPress={() => router.push(`/event/announce/${event.id}`)} style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" }}>
                <Ionicons name="megaphone-outline" size={16} color={colors.navy} />
                <Text style={{ color: colors.navy, fontFamily: fonts.bold }}>{t("New announcement")}</Text>
              </Pressable>
            )}
          </Section>
        ) : null}

        {event.description ? (
          <Section title={t("About Event")}>
            <Text style={[styles.body, { fontSize: 16, lineHeight: 24 }]}>{event.description}</Text>
          </Section>
        ) : null}

        <Section title={t("Details")}>
          <View style={{ gap: 8 }}>
            <Text style={styles.body}>
              <Text style={{ fontFamily: fonts.bold }}>{t("Entry")}: </Text>
              {event.entry_fee ? t("{fee}, paid at the venue", { fee: feeLabel(event.entry_fee) }) : feeLabel(event.entry_fee)}
            </Text>
            <Text style={styles.body}>
              <Text style={{ fontFamily: fonts.bold }}>{t("Spots")}: </Text>
              {event.capacity ? t("{left} of {total} left", { left: spotsLeft ?? 0, total: event.capacity }) : t("Unlimited")}
            </Text>
            {vis && (
              <Text style={styles.body}>
                <Text style={{ fontFamily: fonts.bold }}>{t("Visibility")}: </Text>
                {t(vis.label)} — {t(vis.hint)}
              </Text>
            )}
          </View>
        </Section>
      </ScrollView>

      {showBar && (
        <View style={{ position: "absolute", left: 16, right: 16, bottom: insets.bottom + 16 }}>
          {going ? (
            <Button title={t("You're going")} icon="checkmark-circle" variant="secondary" onPress={() => setRegister(true)} />
          ) : (
            <Button
              title={cap === "full" ? t("Event is full") : t("Register")}
              icon="ticket-outline"
              disabled={cap === "full"}
              onPress={() => (needAccount() ? undefined : setRegister(true))}
            />
          )}
        </View>
      )}

      <RegisterSheet
        visible={register}
        event={event}
        me={me}
        busy={busy}
        onClose={() => setRegister(false)}
        onRegister={async () => {
          await rsvp("going", t("You're going! 🎉"));
          setRegister(false);
        }}
        onCancel={async () => {
          await rsvp("declined", t("We let the host know you can't make it"));
          setRegister(false);
        }}
      />

      <Modal visible={more} transparent animationType="fade" onRequestClose={() => setMore(false)}>
        <Pressable onPress={() => setMore(false)} style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: "flex-end", padding: 16, paddingBottom: insets.bottom + 16 }}>
          <Animated.View {...moreSwipe.panHandlers} style={[styles.listGroup, { width: "100%", maxWidth: 640, alignSelf: "center" }, moreSwipe.style]}>
            {[
              { icon: "navigate-outline" as IconName, label: t("Get directions"), onPress: () => Linking.openURL(directionsUrl(event)) },
              { icon: "person-outline" as IconName, label: t("View {name}'s profile", { name: event.host.display_name }), onPress: () => router.push(`/user/${event.host.handle}`) },
              ...(event.can_invite ? [{ icon: "person-add-outline" as IconName, label: t("Invite friends"), onPress: () => router.push(`/event/invite/${event.id}`) }] : []),
              ...(event.my_status && event.my_status !== "declined" ? [{ icon: "close-circle-outline" as IconName, label: t("Can't go"), onPress: () => rsvp("declined", t("Got it, you can't make it")) }] : []),
            ].map((a, i, arr) => (
              <Pressable
                key={a.label}
                onPress={() => {
                  setMore(false);
                  a.onPress();
                }}
                style={({ pressed }) => [
                  { flexDirection: "row", alignItems: "center", gap: 12, padding: 16 },
                  i < arr.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border },
                  pressed && { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Ionicons name={a.icon} size={20} color={colors.navy} />
                <Text style={[styles.body, { fontFamily: fonts.bold }]}>{a.label}</Text>
              </Pressable>
            ))}
          </Animated.View>
        </Pressable>
      </Modal>
    </View>
  );
}

/** Шторка реєстрації (як у Luma): міні-шапка івенту, від чийого імені, внесок і місця, кнопка Register. */
function RegisterSheet({
  visible,
  event,
  me,
  busy,
  onClose,
  onRegister,
  onCancel,
}: {
  visible: boolean;
  event: EventDetail;
  me: Profile | null;
  busy: Rsvp | "delete" | null;
  onClose: () => void;
  onRegister: () => void;
  onCancel: () => void;
}) {
  const going = event.my_status === "going";
  const spotsLeft = event.capacity ? Math.max(0, event.capacity - event.going_count) : null;
  const rows: [IconName, string, string][] = [
    ["calendar-outline", t("When"), whenLine(event)],
    ["location-outline", t("Where"), event.venue ? `${event.venue}, ${cityName(event.city)}` : cityName(event.city)],
    ["ticket-outline", t("Entry"), event.entry_fee ? t("{fee}, paid at the venue", { fee: feeLabel(event.entry_fee) }) : t("Free")],
    ["people-outline", t("Spots"), spotsLeft !== null ? t("{left} left of {total}", { left: spotsLeft, total: event.capacity ?? 0 }) : t("Unlimited")],
  ];
  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      dragAnywhere
      header={
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", padding: 14 }}>
            <Text style={styles.h3}>{going ? t("Your registration") : t("Registration")}</Text>
            <View style={{ position: "absolute", right: 14 }}>
              <IconButton icon="close" label={t("Close")} onPress={onClose} />
            </View>
          </View>
      }
    >
          <View style={{ paddingHorizontal: 16, gap: 16 }}>
            <View style={{ flexDirection: "row", gap: 12, alignItems: "center", paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <EventCover cover={event.cover} cat={event.category} size={64} />
              <View style={{ flex: 1 }}>
                <Text style={styles.h3} numberOfLines={2}>
                  {event.title}
                </Text>
                <Text style={styles.muted}>{t("Hosted by {name}", { name: event.host.display_name })}</Text>
              </View>
            </View>

            {me && (
              <View style={{ gap: 8 }}>
                <Text style={{ color: colors.muted, fontFamily: fonts.semibold }}>{t("Registering as")}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
                  <Avatar person={me} size={36} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.body, { fontFamily: fonts.bold }]}>{me.display_name}</Text>
                    <Text style={[styles.muted, { fontSize: 13 }]}>{t("The host and guests will see your profile @{handle}", { handle: me.handle })}</Text>
                  </View>
                </View>
              </View>
            )}

            <View style={{ gap: 10 }}>
              {rows.map(([icon, label, value]) => (
                <View key={label} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Ionicons name={icon} size={18} color={colors.muted} />
                  <Text style={[styles.muted, { width: 52 }]}>{label}</Text>
                  <Text style={[styles.body, { flex: 1 }]} numberOfLines={2}>
                    {value}
                  </Text>
                </View>
              ))}
            </View>

            {going ? (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: 14, backgroundColor: colors.upSoft }}>
                  <Ionicons name="checkmark-circle" size={20} color={colors.up} />
                  <Text style={[styles.body, { color: colors.up, fontFamily: fonts.bold, flex: 1 }]}>{t("You're registered. See you there!")}</Text>
                </View>
                <Button title={t("Can't go anymore")} variant="danger" loading={busy === "declined"} onPress={onCancel} />
              </>
            ) : (
              <Button title={t("Register")} icon="ticket-outline" loading={busy === "going"} disabled={spotsLeft === 0} onPress={onRegister} />
            )}
          </View>
    </SheetModal>
  );
}
