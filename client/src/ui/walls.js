export const WALLS = ['w10', 'w8', 'w9', 'w11', 'w12', 'w13', 'w14', 'w15', 'w16', 'w17', 'w18', 'w19', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7'], PROW = ['w20', 'w21', 'w22', 'w23', 'w24', 'w25', 'w26', 'w27', 'w28', 'w29'];
export const wallOf = (w, pro) => (PROW.includes(w) && !pro ? 'w10' : w);
