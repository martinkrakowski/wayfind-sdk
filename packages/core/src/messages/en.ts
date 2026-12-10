import type { MessageCatalog } from '../format.js';
import type { TurnDirection } from '../types.js';

const TURN_TEXT: { readonly [D in TurnDirection]: string } = {
  'slight-left': 'Bear left',
  left: 'Turn left',
  'sharp-left': 'Turn sharp left',
  'slight-right': 'Bear right',
  right: 'Turn right',
  'sharp-right': 'Turn sharp right',
  'u-turn': 'Turn around',
};

/** The built-in English message catalogue. */
export const messagesEn: MessageCatalog = {
  depart: () => 'Start walking',
  turn: ({ direction, landmark }) => {
    const base = TURN_TEXT[direction];
    return landmark === undefined ? base : `${base} at ${landmark}`;
  },
  levelChange: ({ connectorType, direction, levelName }) =>
    connectorType === 'elevator'
      ? `Take the elevator to ${levelName}`
      : `Take the ${connectorType === 'stairs' ? 'stairs' : connectorType} ${direction} to ${levelName}`,
  arrive: ({ name }) => (name === undefined ? 'You have arrived' : `Arrive at ${name}`),
};
