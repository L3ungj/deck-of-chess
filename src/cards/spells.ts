import { Card } from "@/types/card";
import { CARD_COSTS } from "@shared/costs";
import recaptureImage from "@/assets/Spell_recapture.svg";
import cloneImage from "@/assets/Spell_clone.svg";
import invincibilityImage from "@/assets/Spell_invincibility.svg";
import petrifyImage from "@/assets/Spell_petrify.svg";
import goldmineImage from "@/assets/wgt.svg";
import stoneritualImage from "@/assets/Spell_stoneritual.svg";

const C_RECAPTURE: Card = {
  name: "Recapture",
  description:
    "Cannot be played normally. When stoned, if an opponent captured one of your pieces last turn, you may move any of your pieces to that square to recapture.",
  image: recaptureImage,
  type: "drag",
  buyCost: CARD_COSTS.recapture.buy,
  playCost: CARD_COSTS.recapture.play,
  stoneCost: CARD_COSTS.recapture.stone,
  convertValue: CARD_COSTS.recapture.convert,
};

const C_CLONE: Card = {
  name: "Clone",
  description:
    "Play on one of your non-king pieces. A copy of that piece is placed on the square directly behind it (toward your back rank). The target square must be vacant.",
  image: cloneImage,
  type: "apply",
  buyCost: CARD_COSTS.clone.buy,
  playCost: CARD_COSTS.clone.play,
  stoneCost: CARD_COSTS.clone.stone,
  convertValue: CARD_COSTS.clone.convert,
};

const C_INVINCIBILITY: Card = {
  name: "Invincibility",
  description:
    "Play on any non-king piece. That piece cannot be captured until the start of your next turn.",
  image: invincibilityImage,
  type: "apply",
  buyCost: CARD_COSTS.invincibility.buy,
  playCost: CARD_COSTS.invincibility.play,
  stoneCost: CARD_COSTS.invincibility.stone,
  convertValue: CARD_COSTS.invincibility.convert,
};

const C_PETRIFY: Card = {
  name: "Petrify",
  description:
    "Play on any piece. That piece cannot move until the start of your next turn.",
  image: petrifyImage,
  type: "apply",
  buyCost: CARD_COSTS.petrify.buy,
  playCost: CARD_COSTS.petrify.play,
  stoneCost: CARD_COSTS.petrify.stone,
  convertValue: CARD_COSTS.petrify.convert,
};

const C_GOLDMINE: Card = {
  name: "Gold Mine",
  description:
    "Buy to place a Gold Mine piece on your side of the board. Play this card on an allied Gold Mine piece to gain +2 gold. The Gold Mine piece cannot move.",
  image: goldmineImage,
  type: "apply",
  buyCost: CARD_COSTS.goldmine.buy,
  playCost: CARD_COSTS.goldmine.play,
  stoneCost: CARD_COSTS.goldmine.stone,
  convertValue: CARD_COSTS.goldmine.convert,
};

const C_STONERITUAL: Card = {
  name: "Stone Ritual",
  description:
    "Choose one of your pawns. If there are four of your other pawns below it forming a star shape, sacrifice all 5 pawns to start the ritual: DESTROY THE ENEMY KING.",
  image: stoneritualImage,
  type: "apply",
  buyCost: CARD_COSTS.stoneritual.buy,
  playCost: CARD_COSTS.stoneritual.play,
  stoneCost: CARD_COSTS.stoneritual.stone,
  convertValue: CARD_COSTS.stoneritual.convert,
};

/** Display data for every spell card, keyed by CardType. */
export const SPELL_CARDS: Record<string, Card> = {
  recapture: C_RECAPTURE,
  clone: C_CLONE,
  invincibility: C_INVINCIBILITY,
  petrify: C_PETRIFY,
  goldmine: C_GOLDMINE,
  stoneritual: C_STONERITUAL,
};

export { C_RECAPTURE, C_CLONE, C_INVINCIBILITY, C_PETRIFY, C_GOLDMINE, C_STONERITUAL };
