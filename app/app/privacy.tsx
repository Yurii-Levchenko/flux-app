// Політика конфіденційності (коротка версія для MVP). Текст відповідає тому, що реально зберігає бекенд.
import { ScrollView, Text } from "react-native";

import { Card, styles } from "../src/ui";

const SECTIONS: [string, string][] = [
  [
    "What we store",
    "A random device ID created on your phone, the cards in your collection, and a log of your scans (date, which card we recognized, how sure we were). If you create an account — your email.",
  ],
  ["What we never store", "Your card photos. A photo is sent to our server, read, and thrown away right after the scan."],
  [
    "Who processes it",
    "Our servers run on Render (EU, Frankfurt) with a database at Supabase. Card recognition uses Anthropic's Claude. Card catalog and prices come from TCGdex, TCGplayer and Cardmarket.",
  ],
  [
    "Your rights",
    "You can get a copy of your data or delete it at any time. Deleting your account in Settings → Account removes your profile and collection immediately. For a copy of your data, contact us.",
  ],
  ["No ads, no selling", "We don't sell your data and don't show ads."],
];

export default function Privacy() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.muted}>Last updated: December 1, 2026</Text>
      {SECTIONS.map(([title, text]) => (
        <Card key={title}>
          <Text style={styles.h3}>{title}</Text>
          <Text style={styles.body}>{text}</Text>
        </Card>
      ))}
    </ScrollView>
  );
}
