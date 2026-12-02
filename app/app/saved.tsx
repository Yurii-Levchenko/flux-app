// Збережені картки (вішліст) і картки з тегами.
import { ScrollView } from "react-native";

import { SavedList } from "../src/SavedList";
import { styles } from "../src/ui";

export default function Saved() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <SavedList />
    </ScrollView>
  );
}
