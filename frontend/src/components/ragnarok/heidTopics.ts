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
      { pose: 'mahnt', text: 'Fällt es bis Sonntag, gibt es Gold und zwei Eisen. Steht es dann noch, liegt das angegriffene Viertel in Trümmern, bis du dort wieder ein Herzstück trainierst.' },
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
    key: 'laden', title: 'Ausstattung und Theke',
    due: (state) => opened(state).length > 0 && (state.city.wallet?.gold ?? 0) >= 150,
    pages: [
      { pose: 'zeigt', text: 'Für Gold kaufst du Ausstattung: Kreidestation, Boxsack, Kaminecke, Sauna. Jedes Stück lockt andere Gäste an. Mit dir wachsen sie nicht, sie machen dein Haus nur beliebter.' },
      { pose: 'liest', text: 'Auf die Theke stellst du, was du selbst oft isst: alles, was du an drei Tagen getrackt hast, mit deinen echten Werten. Krieger wollen Protein, Arbeiter werden gern satt, die Älteren mögen es leicht, Studenten süß.' },
    ],
  },
  {
    key: 'ausbau', title: 'Ausbau und Eisen',
    due: (state) => opened(state).length > 0 && (state.city.wallet?.iron ?? 0) >= 3,
    pages: [
      { pose: 'prophezeit', text: 'Eisen bekommst du nur für Taten: jeder Tag mit neuem Bestwert, jede bestandene Prüfung, jedes besiegte Wesen. Kaufen kann man es nicht.' },
      { pose: 'zeigt', text: 'Gold und Eisen zusammen bauen ein Gym aus: Platz für mehr Herzstücke, Ausstattung und Theke, mehr Gäste, und das Haus wächst sichtbar mit.' },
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
