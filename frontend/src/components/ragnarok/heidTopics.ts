import type { HeidPage } from './HeidDialog';
import type { RagnarokState } from './types';

/**
 * Heid explains the game: every topic once by itself the first time it matters (one per visit), and any time
 * again from "Frag Heid". Fixed texts, no LLM.
 */
export interface HeidTopic { key: string; title: string; pages: HeidPage[]; due?: (state: RagnarokState) => boolean }

const opened = (state: RagnarokState) => state.city.gyms.filter((gym) => gym.opened);

export const HEID_TOPICS: HeidTopic[] = [
  {
    key: 'truemmer', title: 'Trümmer',
    due: (state) => state.city.gyms.some((gym) => gym.ruined),
    pages: [
      { pose: 'mahnt', text: 'Das Wesen hat ein Viertel verwüstet. Seine Gyms liegen in Trümmern: keine Gäste, kein Gold, keine Bewertungen.' },
      { pose: 'zeigt', text: 'Ein ganz normales Training mit einem ihrer Herzstücke baut ein Gym wieder auf. Kein Maximalversuch, nur Arbeit. Deine Stufen sind nicht verloren.' },
    ],
  },
  {
    key: 'ragnarok', title: 'Die Wellen von Ragnarök',
    due: (state) => state.city.year?.season === 'ragnarok',
    pages: [
      { pose: 'mahnt', text: 'Es ist so weit. Jede Woche eine Welle, und jede ist stärker als ein normales Wesen. Deine Wehrkraft trägt dich, den Rest musst du in diesen drei Wochen liefern.' },
    ],
  },
  {
    key: 'gyms', title: 'Gyms gründen',
    due: (state) => state.city.gyms.length === 0 && state.city.places.total > 0,
    pages: [
      { pose: 'zeigt', text: 'Auf den Bauplätzen der Viertel gründest du Gyms. Wie viele du haben darfst, bestimmt dein Titel. Mit jedem Titel öffnet sich auch ein neues Viertel.' },
      { pose: 'liest', text: 'Jedes Viertel hat seine eigenen Bewohner: Arbeiter im Hafen, die Älteren in der Altstadt, Studenten im Gelehrtenviertel, Händler am Markt, Krieger im Kriegerviertel. Sie werden deine Gäste.' },
    ],
  },
  {
    key: 'wesen', title: 'Das Wesen der Woche',
    due: (state) => Boolean(state.beast),
    pages: [
      { pose: 'prophezeit', text: 'Jeden Montag steigt ein Wesen aus den alten Sagen vor der Stadt auf und greift ein Viertel an. Seine Leiste siehst du oben, unter deinen Münzen.' },
      { pose: 'zeigt', text: 'Jeder XP ist ein Treffer: Sätze, Bestwerte, Essen tracken, Kalorien, Protein, Wiegen, dein Trend. Sätze an Herzstücken treffen härter. Seine Kraft richtet sich nach deinen letzten vier Wochen. Bleib, wie du bist, und es fällt.' },
      { pose: 'mahnt', text: 'Fällt es bis Sonntag, gibt es Gold, so viel wie seine Kraft. Steht es dann noch, liegt das Viertel in Trümmern, bis du dort ein Herzstück trainierst, und jedes Gym dort verliert sein teuerstes Stück Ausstattung.' },
      { pose: 'gruebelt', text: 'Die Wesen werden mit dem Jahr stärker. Halte mit: Jeder Ausbau, jedes Gym und jeder Abschnitt von Walhall erhöht deine Wehrkraft, und die verstärkt jeden Treffer.' },
    ],
  },
  {
    key: 'herzstuecke', title: 'Herzstücke und Pflege',
    due: (state) => state.city.gyms.some((gym) => !gym.opened),
    pages: [
      { pose: 'zeigt', text: 'Jede Übung, die du an drei Tagen trainiert hast, trägt einen Grundstein. Stell sie als Herzstück in ein Gym. Mit dem dritten Herzstück eröffnet es.' },
      { pose: 'liest', text: 'Ein Herzstück steigt eine Stufe für jeden Trainingstag mit neuem Bestwert. Was du trainierst, bestimmt das Haus: freie Langhantel macht einen Eisenkeller, Isolation eine Halle der Formen, Maschinen ein Zirkelhaus.' },
      { pose: 'mahnt', text: 'Lässt du ein Herzstück liegen, ruht es nach zehn Tagen und verstaubt nach drei Wochen. Staub vertreibt die Gäste. Ein Satz, der deinen alten Wert hält, wischt ihn weg.' },
    ],
  },
  {
    key: 'gold', title: 'Gäste, Gold und Ruf',
    due: (state) => opened(state).length > 0,
    pages: [
      { pose: 'jubelt', text: 'Dein Gym hat eröffnet. Gäste aus dem Viertel kommen und zahlen Gold, das sich am Haus sammelt. Tipp auf die Münze über dem Dach, um es einzusammeln. Nach zwei Tagen ist der Speicher voll.' },
      { pose: 'gruebelt', text: 'Wie viele kommen, hängt am Profil und den Bewohnern des Viertels, an den Stufen und der Pflege deiner Herzstücke, an Ausstattung, Theke und deinem Ruf.' },
      { pose: 'lacht', text: 'Gäste schreiben Bewertungen, mal freundlich, mal spitz. Ihr Durchschnitt ist dein Ruf. Eine Sprechblase am Haus sagt dir, wenn eine neue da ist.' },
    ],
  },
  {
    key: 'walhall', title: 'Walhall und Ragnarök',
    due: (state) => opened(state).length > 0 && Boolean(state.city.year),
    pages: [
      { pose: 'prophezeit', text: 'Hör mir zu, Schmied. Am 15. November kommt Ragnarök, das Ende der Welt. Drei Wellen, drei Wochen: Fenrir, Jörmungandr und Surtr.' },
      { pose: 'zeigt', text: 'Hinter der Schmiede liegt der Bauplatz von Walhall. Acht Abschnitte bis zur Halle der Götter. Jeder macht deine Stadt stärker, wenn die Wellen kommen.' },
      { pose: 'liest', text: 'Steck dein Gold zuerst in die Gyms, denn sie bringen mehr Gold. Wenn dein Imperium steht, gehört das Gold nach Walhall. Wer Ende 2027 noch steht, erlebt, wie eine neue Welt aufsteigt.' },
    ],
  },
  {
    key: 'laden', title: 'Ausstattung und Theke',
    due: (state) => opened(state).length > 0 && (state.city.wallet?.gold ?? 0) >= 150,
    pages: [
      { pose: 'zeigt', text: 'Für Gold kaufst du Ausstattung: Kreidestation, Boxsack, Kaminecke, Sauna. Jedes Stück lockt andere Gäste an. Mit dir wachsen sie nicht, sie machen dein Haus nur beliebter.' },
      { pose: 'liest', text: 'Auf die Theke stellst du, was du selbst oft isst: alles, was du an drei Tagen getrackt hast, mit deinen echten Werten. Krieger wollen Protein, Arbeiter werden gern satt, die Älteren mögen es leicht, Studenten süß.' },
    ],
  },
  {
    key: 'ausbau', title: 'Ausbau und Investition',
    due: (state) => opened(state).some((gym) => gym.next_extension && (state.city.wallet?.gold ?? 0) >= gym.next_extension.gold),
    pages: [
      { pose: 'zeigt', text: 'Gold arbeitet für dich. Jede Ausbaustufe und jedes Stück Ausstattung kostet genau so viel, wie es deinem Gym in sechs Wochen einbringt. Es lohnt sich also immer, und was du früh baust, zahlt sich am längsten aus.' },
      { pose: 'liest', text: 'Die Theke kostet nichts und lässt alles schneller zurückfließen. Wenn alles ausgebaut ist, gehört dein Gold Walhall.' },
      { pose: 'prophezeit', text: 'Gold gibt es auch für Taten: für jeden Tag mit neuem Bestwert, jede bestandene Prüfung und jedes besiegte Wesen.' },
    ],
  },
  {
    key: 'julfrieden', title: 'Julfrieden',
    due: (state) => state.city.year?.season === 'julfrieden',
    pages: [
      { pose: 'verneigt', text: 'Ragnarök ist vorüber. Bis Silvester herrscht Julfrieden: keine Wesen mehr. Am Ende des Jahres schließe ich die Chronik deiner Stadt.' },
    ],
  },
  {
    key: 'schmiede', title: 'Schmiede, Prüfungen und Titel',
    pages: [
      { pose: 'zeigt', text: 'Alles, was du tust, wird zu XP: Sätze, Bestwerte, Essen tracken, Kalorien im Band, Protein, Wiegen und dein Trend. Die XP lassen deine Schmiede wachsen.' },
      { pose: 'liest', text: 'Reicht die Glut für die nächste Stufe, ritze ich dir eine Prüfung in den Runenstein, eine Aufgabe aus deinen eigenen Werten. Mit jedem Titel bekommst du mehr Gym-Plätze und ein neues Viertel.' },
    ],
  },
];

/** The first topic that matters now and was not explained yet. */
export function nextTopic(state: RagnarokState, seen: string[]): HeidTopic | null {
  return HEID_TOPICS.find((topic) => topic.due && !seen.includes(topic.key) && topic.due(state)) ?? null;
}
