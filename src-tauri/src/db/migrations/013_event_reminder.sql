-- Migration 013 : rappel propre à un événement, en minutes avant son début (minuit pour une journée entière,
-- donc une valeur négative tombe pendant la journée : -540 = le jour même à 9 h).
-- NULL : réglage général de Paramètres → Rappels. -1 : pas de rappel.

ALTER TABLE events ADD COLUMN reminder INTEGER;
