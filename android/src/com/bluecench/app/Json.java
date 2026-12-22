package com.bluecench.app;
import java.util.*;
/** Just enough JSON for small flat messages, so the network part needs no library. */
public final class Json {
  private static final char[] B = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".toCharArray();
  public static String str(String s) { StringBuilder b = new StringBuilder("\""); if (s != null) for (int i = 0; i < s.length(); i++) { char c = s.charAt(i); if (c == '"' || c == '\\') b.append('\\').append(c); else if (c < 32 || c == 0x2028 || c == 0x2029 || c == '<') b.append(String.format("\\u%04x", (int) c)); else b.append(c); } return b.append('"').toString(); }
  public static String b64(byte[] d, int n) { StringBuilder s = new StringBuilder((n + 2) / 3 * 4); for (int i = 0; i < n; i += 3) { int v = (d[i] & 255) << 16 | (i + 1 < n ? (d[i + 1] & 255) << 8 : 0) | (i + 2 < n ? d[i + 2] & 255 : 0); s.append(B[v >> 18]).append(B[v >> 12 & 63]).append(i + 1 < n ? B[v >> 6 & 63] : '=').append(i + 2 < n ? B[v & 63] : '='); } return s.toString(); }
  public static byte[] unb64(String s) { int n = s.length(), e = n; while (e > 0 && s.charAt(e - 1) == '=') e--; byte[] o = new byte[e * 6 / 8]; int v = 0, bits = 0, k = 0; for (int i = 0; i < e; i++) { char c = s.charAt(i); int x = c >= 'A' && c <= 'Z' ? c - 'A' : c >= 'a' && c <= 'z' ? c - 71 : c >= '0' && c <= '9' ? c + 4 : c == '+' ? 62 : c == '/' ? 63 : -1; if (x < 0) throw new IllegalArgumentException("base64"); v = v << 6 | x; bits += 6; if (bits >= 8) { bits -= 8; o[k++] = (byte) (v >> bits); } } return o; }
  public static Map<String, String> flat(String s) {
    Map<String, String> m = new HashMap<String, String>(); int[] i = {0}; ws(s, i); if (at(s, i) != '{') return m; i[0]++;
    while (true) { ws(s, i); if (at(s, i) != '"') return m; String k = quoted(s, i); ws(s, i); if (at(s, i) != ':') return m; i[0]++; ws(s, i); if (at(s, i) == '"') m.put(k, quoted(s, i)); else { int a = i[0]; while (i[0] < s.length() && ",}".indexOf(s.charAt(i[0])) < 0) i[0]++; m.put(k, s.substring(a, i[0]).trim()); } ws(s, i); if (at(s, i) != ',') return m; i[0]++; }
  }
  private static char at(String s, int[] i) { return i[0] < s.length() ? s.charAt(i[0]) : 0; }
  private static void ws(String s, int[] i) { while (i[0] < s.length() && s.charAt(i[0]) <= ' ') i[0]++; }
  private static String quoted(String s, int[] i) { StringBuilder b = new StringBuilder(); i[0]++; while (i[0] < s.length()) { char c = s.charAt(i[0]++); if (c == '"') break; if (c == '\\' && i[0] < s.length()) { c = s.charAt(i[0]++); if (c == 'u' && i[0] + 4 <= s.length()) { b.append((char) Integer.parseInt(s.substring(i[0], i[0] + 4), 16)); i[0] += 4; } else b.append(c == 'n' ? '\n' : c == 't' ? '\t' : c == 'r' ? '\r' : c); } else b.append(c); } return b.toString(); }
}
