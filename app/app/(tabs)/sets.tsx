// Sets: усі сети Pokémon TCG (англійські або японські) і прогрес збору кожного.
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";

import { listSets, setIdOf, type Lang, type SetBrief } from "../../src/catalog";
import { useCollection } from "../../src/collection";
import { SetTile } from "../../src/sets";
import { Button, EmptyState, ErrorBox, LargeHeader, Loading, SearchField, Segmented, styles } from "../../src/ui";

type Tab = "progress" | "all" | "done";
const PAGE = 40;

export default function Sets() {
  const { data } = useCollection();
  const [lang, setLang] = useState<Lang>("en");
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [sets, setSets] = useState<SetBrief[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);

  const load = () => {
    setSets(null);
    setError(null);
    listSets(lang).then(setSets, () => setError("Couldn't load sets. Check your connection."));
  };
  useEffect(load, [lang]);

  // Скільки карток кожного сету вже є в колекції (ID картки = ID сету + номер).
  const owned = useMemo(() => {
    const m = new Map<string, number>();
    if (lang !== "en") return m;
    new Set(data?.items.map((i) => i.card_id)).forEach((id) => m.set(setIdOf(id), (m.get(setIdOf(id)) ?? 0) + 1));
    return m;
  }, [data, lang]);

  const filtered = useMemo(() => {
    let list = sets ?? [];
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((s) => s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q));
    const done = (s: SetBrief) => (owned.get(s.id) ?? 0) >= (s.cardCount.official || s.cardCount.total);
    if (tab === "progress") list = list.filter((s) => (owned.get(s.id) ?? 0) > 0 && !done(s));
    if (tab === "done") list = list.filter(done);
    return list;
  }, [sets, query, tab, owned]);

  return (
    <View style={styles.screen}>
      <LargeHeader
        title="Sets"
        right={
          <Segmented<Lang>
            value={lang}
            onChange={setLang}
            style={{ width: 170 }}
            options={[
              { value: "en", label: "English" },
              { value: "ja", label: "Japanese" },
            ]}
          />
        }
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <SearchField value={query} onChangeText={setQuery} placeholder="Search sets" />
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: "progress", label: "In progress" },
            { value: "all", label: "All" },
            { value: "done", label: "Done" },
          ]}
        />
        {error && <ErrorBox message={error} onRetry={load} />}
        {!sets && !error && <Loading label="Loading sets…" />}

        {sets && filtered.length === 0 && tab === "progress" && (
          <EmptyState art="set" title="No set started" text="Add a card from any set and track how close you are to completing it.">
            <Button title="Track a set" icon="flag-outline" onPress={() => router.push("/scan")} variant="gold" />
            <Button title="Browse all sets" icon="grid-outline" variant="secondary" onPress={() => setTab("all")} />
          </EmptyState>
        )}
        {sets && filtered.length === 0 && tab === "done" && (
          <EmptyState art="set" title="No set finished yet" text="Complete every card of a set and it shows up here." />
        )}
        {sets && filtered.length === 0 && tab === "all" && <EmptyState art="search" title="No sets match" text="Try another name." />}

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "space-between" }}>
          {filtered.slice(0, limit).map((s) => (
            <SetTile key={s.id} set={s} owned={owned.get(s.id) ?? 0} lang={lang} />
          ))}
        </View>
        {filtered.length > limit && <Button title="Show more sets" variant="secondary" onPress={() => setLimit((l) => l + PAGE)} />}
      </ScrollView>
    </View>
  );
}
