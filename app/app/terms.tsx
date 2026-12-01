// Умови використання (коротка версія для MVP).
import { ScrollView, Text } from "react-native";

import { Card, styles } from "../src/ui";

const SECTIONS: [string, string][] = [
  ["Prices are estimates", "Prices show recent market data from public sources. They are not an appraisal or an offer to buy. Always check recent sales before you buy, sell or grade."],
  ["Grading tips", "The grading tip is a calculation based on the prices you enter and typical grading odds. It is not financial advice."],
  ["Not affiliated", "Mintbinder is an independent app. It is not affiliated with, endorsed or sponsored by The Pokémon Company, Nintendo, Game Freak, Creatures, TCGplayer or Cardmarket. Card names and images belong to their owners."],
  ["Fair use", "Don't use the app to scrape data or overload the service."],
  ["Beta", "Mintbinder is in early access. Features may change, and some are marked as coming soon."],
];

export default function Terms() {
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
