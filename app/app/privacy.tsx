// Політика конфіденційності (коротка версія для MVP). Текст відповідає тому, що реально зберігає бекенд.
import { ScrollView, Text } from "react-native";

import { Card, styles } from "../src/ui";

const SECTIONS: [string, string][] = [
  [
    "What we store",
    "A random device ID created on your phone, the cards in your collection, cards you save or tag, and a log of your scans (date, which card we recognized, how sure we were). If you create an account — your email.",
  ],
  [
    "What other people see",
    "With an account you get a public profile: your @handle, name, and the city and bio if you add them. Other collectors can see your tagged cards (looking for, for sale, for trade…), your friends count and the public events you host. Your saved cards without tags, your collection and its value stay private.",
  ],
  [
    "Friends and events",
    "We store your friend requests and friends, the events you create (time, place and the pin on the map) and your RSVPs. Public events are visible to everyone; friends-only events to your friends and invited people; invite-only events only to people you invite.",
  ],
  ["Only on your phone", "The list of cards you've recently viewed and your theme choice stay on your device and never reach our server."],
  ["What we never store", "Your card photos. A photo is sent to our server, read, and thrown away right after the scan."],
  [
    "Who processes it",
    "Our servers run on Render (EU, Frankfurt) with a database at Supabase. Card recognition uses Anthropic's Claude. Card catalog and prices come from TCGdex, TCGplayer and Cardmarket. Maps are drawn with Esri tiles built on OpenStreetMap data.",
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
      <Text style={styles.muted}>Last updated: December 2, 2026</Text>
      {SECTIONS.map(([title, text]) => (
        <Card key={title}>
          <Text style={styles.h3}>{title}</Text>
          <Text style={styles.body}>{text}</Text>
        </Card>
      ))}
    </ScrollView>
  );
}
