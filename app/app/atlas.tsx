// Atlas: покемони Kanto, тренери й художники. Тап — усі картки з ними (TCGdex).
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { CardGrid } from "../src/cards";
import { cardImage, listIllustrators, searchCards, type CardBrief } from "../src/catalog";
import { useSameArt } from "../src/sameArt";
import { ownedIds, useCollection } from "../src/collection";
import { t, tk } from "../src/i18n";
import { Card, Chip, EmptyState, Loading, SearchField, Segmented, colors, fonts, styles } from "../src/ui";

type Tab = "pokemon" | "trainers" | "artists";
type Pick = { kind: "name" | "illustrator"; value: string };

const KANTO =
  "Bulbasaur Ivysaur Venusaur Charmander Charmeleon Charizard Squirtle Wartortle Blastoise Caterpie Metapod Butterfree Weedle Kakuna Beedrill Pidgey Pidgeotto Pidgeot Rattata Raticate Spearow Fearow Ekans Arbok Pikachu Raichu Sandshrew Sandslash Nidoran♀ Nidorina Nidoqueen Nidoran♂ Nidorino Nidoking Clefairy Clefable Vulpix Ninetales Jigglypuff Wigglytuff Zubat Golbat Oddish Gloom Vileplume Paras Parasect Venonat Venomoth Diglett Dugtrio Meowth Persian Psyduck Golduck Mankey Primeape Growlithe Arcanine Poliwag Poliwhirl Poliwrath Abra Kadabra Alakazam Machop Machoke Machamp Bellsprout Weepinbell Victreebel Tentacool Tentacruel Geodude Graveler Golem Ponyta Rapidash Slowpoke Slowbro Magnemite Magneton Farfetch'd Doduo Dodrio Seel Dewgong Grimer Muk Shellder Cloyster Gastly Haunter Gengar Onix Drowzee Hypno Krabby Kingler Voltorb Electrode Exeggcute Exeggutor Cubone Marowak Hitmonlee Hitmonchan Lickitung Koffing Weezing Rhyhorn Rhydon Chansey Tangela Kangaskhan Horsea Seadra Goldeen Seaking Staryu Starmie Mr._Mime Scyther Jynx Electabuzz Magmar Pinsir Tauros Magikarp Gyarados Lapras Ditto Eevee Vaporeon Jolteon Flareon Porygon Omanyte Omastar Kabuto Kabutops Aerodactyl Snorlax Articuno Zapdos Moltres Dratini Dragonair Dragonite Mewtwo Mew"
    .split(" ")
    .map((n) => n.replace("_", " "));

// Імена тренерів, міст, регіонів і команд — власні назви з Pokémon, не перекладаємо; описові підписи — через tk().
const TRAINERS: [string, string][] = [
  ["Team Rocket", tk("Kanto villains")],
  ["Brock", "Pewter City Gym"],
  ["Misty", "Cerulean City Gym"],
  ["Lt. Surge", "Vermilion City Gym"],
  ["Erika", "Celadon City Gym"],
  ["Koga", "Fuchsia City Gym"],
  ["Sabrina", "Saffron City Gym"],
  ["Blaine", "Cinnabar Island Gym"],
  ["Giovanni", "Viridian City Gym"],
  ["Cynthia", tk("Sinnoh Champion")],
  ["N", "Team Plasma"],
  ["Lillie", "Alola"],
  ["Marnie", "Galar"],
  ["Iono", "Paldea"],
];

export default function Atlas() {
  const { data } = useCollection();
  const [tab, setTab] = useState<Tab>("pokemon");
  const [query, setQuery] = useState("");
  const [pick, setPick] = useState<Pick | null>(null);
  const [artists, setArtists] = useState<string[] | null>(null);

  useEffect(() => {
    if (tab === "artists" && !artists) listIllustrators().then((a) => setArtists(a.filter((x) => !x.includes('"'))), () => setArtists([]));
  }, [tab, artists]);

  const names = useMemo(() => (data?.items ?? []).map((i) => i.name.toLowerCase()), [data]);
  const has = (n: string) => names.some((x) => x.includes(n.toLowerCase()));
  const q = query.trim().toLowerCase();

  if (pick) return <PickResults pick={pick} onBack={() => setPick(null)} />;

  const total = tab === "pokemon" ? KANTO.length : tab === "trainers" ? TRAINERS.length : artists?.length ?? 0;
  const got = tab === "pokemon" ? KANTO.filter(has).length : tab === "trainers" ? TRAINERS.filter(([n]) => has(n)).length : 0;
  const caption =
    tab === "pokemon"
      ? t("Pokémon with a card in your collection")
      : tab === "trainers"
        ? t("trainers with a card in your collection")
        : t("artists with a card in your collection");

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <SearchField value={query} onChangeText={setQuery} placeholder={t("Pokémon, trainer or artist")} />
      <Segmented<Tab>
        value={tab}
        onChange={(next) => {
          setTab(next);
          setQuery("");
        }}
        options={[
          { value: "pokemon", label: t("Pokémon") },
          { value: "trainers", label: t("Trainers") },
          { value: "artists", label: t("Artists") },
        ]}
      />
      <Card style={{ flexDirection: "row", alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.big}>
            {got}
            <Text style={[styles.muted, { fontSize: 16 }]}>/{total}</Text>
          </Text>
          <Text style={styles.muted}>{caption}</Text>
        </View>
        <Ring pct={total ? got / total : 0} />
      </Card>

      {tab === "pokemon" && (
        <Card>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
            <Text style={styles.h3}>
              Kanto <Text style={[styles.muted, { fontSize: 11, letterSpacing: 1 }]}>{t("GEN I")}</Text>
            </Text>
            <Text style={styles.muted}>
              {got}/{KANTO.length}
            </Text>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {KANTO.map((n, i) => ({ n, i })).filter(({ n }) => !q || n.toLowerCase().includes(q)).map(({ n, i }) => {
              const own = has(n);
              return (
                <Pressable
                  key={n}
                  onPress={() => setPick({ kind: "name", value: n })}
                  style={{ width: "23%", aspectRatio: 0.8, borderRadius: 12, backgroundColor: own ? colors.creamSoft : colors.surfaceAlt, alignItems: "center", justifyContent: "center", padding: 4, borderWidth: own ? 1.5 : 0, borderColor: colors.gold }}
                >
                  <Text style={{ fontFamily: fonts.black, fontSize: 15, color: own ? colors.goldDark : colors.faint }}>#{String(i + 1).padStart(3, "0")}</Text>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 10, color: own ? colors.text : colors.muted, textAlign: "center" }} numberOfLines={1}>
                    {n}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>
      )}

      {tab === "trainers" && (
        <View style={styles.listGroup}>
          {TRAINERS.filter(([n]) => !q || n.toLowerCase().includes(q)).map(([n, sub], i, arr) => (
            <Row key={n} title={n} subtitle={t(sub)} owned={has(n)} last={i === arr.length - 1} onPress={() => setPick({ kind: "name", value: n })} />
          ))}
        </View>
      )}

      {tab === "artists" &&
        (!artists ? (
          <Loading />
        ) : (
          <View style={styles.listGroup}>
            {artists
              .filter((a) => !q || a.toLowerCase().includes(q))
              .slice(0, 60)
              .map((a, i, arr) => (
                <Row key={a} title={a} subtitle={t("Illustrator")} last={i === arr.length - 1} onPress={() => setPick({ kind: "illustrator", value: a })} />
              ))}
          </View>
        ))}
    </ScrollView>
  );
}

function Row({ title, subtitle, owned, last, onPress }: { title: string; subtitle: string; owned?: boolean; last?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
        !last && { borderBottomWidth: 1, borderBottomColor: colors.border },
        pressed && { backgroundColor: colors.surfaceAlt },
      ]}
    >
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: owned ? colors.creamSoft : colors.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontFamily: fonts.black, color: owned ? colors.goldDark : colors.steel }}>{title[0]}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.h3}>{title}</Text>
        <Text style={styles.muted}>{subtitle}</Text>
      </View>
      {owned && <Ionicons name="checkmark-circle" size={18} color={colors.up} />}
      <Ionicons name="chevron-forward" size={16} color={colors.faint} />
    </Pressable>
  );
}

function Ring({ pct }: { pct: number }) {
  return (
    <View style={{ width: 56, height: 56, borderRadius: 28, borderWidth: 6, borderColor: pct > 0 ? colors.gold : colors.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontFamily: fonts.extrabold, fontSize: 12, color: colors.muted }}>{Math.round(pct * 100)}%</Text>
    </View>
  );
}

function PickResults({ pick, onBack }: { pick: Pick; onBack: () => void }) {
  const { data } = useCollection();
  const owned = useMemo(() => ownedIds(data), [data]);
  const [cards, setCards] = useState<CardBrief[] | null>(null);
  useEffect(() => {
    const opts = pick.kind === "name" ? { name: pick.value } : { illustrator: pick.value };
    searchCards({ lang: "en", ...opts, perPage: 60 }).then(setCards, () => setCards([]));
  }, [pick]);
  const noImage = useMemo(() => (cards ?? []).filter((c) => !c.image).map((c) => c.id), [cards]);
  const art = useSameArt(noImage, "en", noImage.length > 0, false);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Chip label={t("‹ Atlas")} onPress={onBack} />
        <Text style={styles.h2} numberOfLines={1}>
          {pick.value}
        </Text>
      </View>
      {!cards && <Loading label={t("Finding cards…")} />}
      {cards && cards.length === 0 && <EmptyState art="search" title={t("No cards found")} />}
      {cards && cards.length > 0 && (
        <CardGrid
          cards={cards.map((c) => ({
            key: c.id,
            cardId: c.id,
            name: c.name,
            image: cardImage(c.image) ?? art.images.get(c.id),
            subtitle: `#${c.localId}`,
            owned: owned.has(c.id),
          }))}
        />
      )}
    </ScrollView>
  );
}
