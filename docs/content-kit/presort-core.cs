using System;
using System.Collections.Generic;
using System.Text;
using System.Text.RegularExpressions;

// Text scoring for presort.ps1 (C# 5: Windows PowerShell 5.1 compiles it with Add-Type). ASCII only.
public class PsItem {
  public string Id = "";
  public string Stem = "";
  public string[] Choices = new string[0];
  public string[] Keys = new string[0];
  public HashSet<string> TStem, TKey, TAll, TChoice;
  public string NKey = "";
  public string Obj = "";      // the main objective (1.4)
  public bool InUnit = false;  // a published question citing a section of the unit being sorted
}

public class PsMatch {
  public int Q;
  public double Rank, All, Stem, Key, Choice;
  public bool SameKey;
}

public static class PsCore {
  static HashSet<string> stop = new HashSet<string>((
    "the a an of to and or in on for is are be was were been being which what with that this these those by as at from it its " +
    "can following most best will would should does do did use used using uses into than then so such may might must has have had " +
    "only also when where who whom how why their there they them your you our we he she his her him not no all any each other " +
    "one more about if but both between within without over under while after before must need needs needed want wants make makes " +
    "company organization user users technician administrator engineer network networks").Split(' '));

  public static Dictionary<string, double> Idf = new Dictionary<string, double>();

  public static string Norm(string s) {
    if (s == null) return "";
    s = s.ToLowerInvariant().Replace(" \\n ", " ").Replace("\\n", " ");
    return Regex.Replace(s, "[^a-z0-9]", "");
  }

  static string StemWord(string w) {
    if (w.Length > 4 && w.EndsWith("ies")) return w.Substring(0, w.Length - 3) + "y";
    if (w.Length > 3 && w.EndsWith("s") && !w.EndsWith("ss") && !w.EndsWith("us") && !w.EndsWith("is")) return w.Substring(0, w.Length - 1);
    return w;
  }

  public static HashSet<string> Tokens(string s) {
    HashSet<string> h = new HashSet<string>();
    if (s == null) return h;
    s = Regex.Replace(s.ToLowerInvariant().Replace(" \\n ", " ").Replace("\\n", " "), "(\\d),(\\d)", "$1$2");
    foreach (string raw in Regex.Split(s, "[^a-z0-9]+")) {
      if (raw.Length == 0) continue;
      bool digit = Char.IsDigit(raw[0]);
      if (!digit && raw.Length < 2) continue;
      if (stop.Contains(raw)) continue;
      h.Add(StemWord(raw));
    }
    return h;
  }

  public static void Prepare(PsItem it) {
    it.TStem = Tokens(it.Stem);
    it.TKey = new HashSet<string>();
    foreach (string k in it.Keys) it.TKey.UnionWith(Tokens(k));
    it.TAll = new HashSet<string>(it.TStem); it.TAll.UnionWith(it.TKey);
    it.TChoice = new HashSet<string>();
    foreach (string c in it.Choices) it.TChoice.UnionWith(Tokens(c));
    List<string> nk = new List<string>();
    foreach (string k in it.Keys) nk.Add(Norm(k));
    nk.Sort(StringComparer.Ordinal);
    it.NKey = String.Join("|", nk.ToArray());
  }

  public static void BuildIdf(List<PsItem> docs) {
    Dictionary<string, int> df = new Dictionary<string, int>();
    foreach (PsItem d in docs) {
      HashSet<string> all = new HashSet<string>(d.TStem); all.UnionWith(d.TChoice);
      foreach (string w in all) { int n; df.TryGetValue(w, out n); df[w] = n + 1; }
    }
    Idf = new Dictionary<string, double>();
    foreach (KeyValuePair<string, int> kv in df) Idf[kv.Key] = Math.Log((docs.Count + 1.0) / kv.Value);
  }

  static double W(string w) { double v; if (Idf.TryGetValue(w, out v)) return v; return Math.Log(1.0 + Idf.Count); }

  public static double Cos(HashSet<string> a, HashSet<string> b) {
    if (a.Count == 0 || b.Count == 0) return 0;
    double na = 0, nb = 0, x = 0;
    foreach (string w in a) { double v = W(w); na += v * v; if (b.Contains(w)) x += v * v; }
    foreach (string w in b) { double v = W(w); nb += v * v; }
    if (na == 0 || nb == 0) return 0;
    return x / Math.Sqrt(na * nb);
  }

  // Top n questions for one row. Rank = stem-and-key cosine + 0.5 key cosine + 0.05 same objective
  // + 0.2 in the unit: the best of the scorings back-tested on the Network+ Top off (2026-12-17).
  public static List<PsMatch> Nearest(PsItem r, List<PsItem> qs, int n) {
    List<PsMatch> all = new List<PsMatch>();
    for (int i = 0; i < qs.Count; i++) {
      PsItem q = qs[i];
      PsMatch m = new PsMatch();
      m.Q = i;
      m.All = Cos(r.TAll, q.TAll);
      m.Key = Cos(r.TKey, q.TKey);
      if (m.All < 0.05 && m.Key < 0.05) continue;
      m.Stem = Cos(r.TStem, q.TStem);
      m.Choice = Cos(r.TChoice, q.TChoice);
      m.SameKey = (r.NKey.Length > 0 && r.NKey == q.NKey) || (r.TKey.Count > 0 && r.TKey.SetEquals(q.TKey));
      m.Rank = m.All + 0.5 * m.Key + (r.Obj.Length > 0 && r.Obj == q.Obj ? 0.05 : 0) + (q.InUnit ? 0.2 : 0);
      all.Add(m);
    }
    all.Sort(delegate (PsMatch a, PsMatch b) { return b.Rank.CompareTo(a.Rank); });
    if (all.Count > n) all.RemoveRange(n, all.Count - n);
    return all;
  }

  // Folds rows that are the same question: each row points at the first earlier row whose key, stem,
  // and choices are all this close (back-test: no such pair was ever two new questions).
  public static int[] Fold(List<PsItem> rows, double stemMin, double keyMin, double choiceMin) {
    int[] p = new int[rows.Count];
    for (int i = 0; i < rows.Count; i++) p[i] = i;
    for (int i = 0; i < rows.Count; i++) {
      if (p[i] != i) continue;
      for (int j = i + 1; j < rows.Count; j++) {
        if (p[j] != j) continue;
        PsItem a = rows[i], b = rows[j];
        bool same = a.NKey == b.NKey && Norm(a.Stem) == Norm(b.Stem);
        if (same || (Cos(a.TKey, b.TKey) >= keyMin && Cos(a.TStem, b.TStem) >= stemMin && Cos(a.TChoice, b.TChoice) >= choiceMin)) p[j] = i;
      }
    }
    return p;
  }

  // A row's identity for the disposition ledger: its stem, its choices in any order, and its key, normalized,
  // so a renumbered or re-saved row with the same question keeps its decision.
  public static string Sig(PsItem it) {
    List<string> c = new List<string>();
    foreach (string x in it.Choices) c.Add(Norm(x));
    c.Sort(StringComparer.Ordinal);
    return Hash(Norm(it.Stem) + "#" + String.Join("|", c.ToArray()) + "#" + it.NKey);
  }

  public static string Hash(string s) {
    byte[] b = System.Security.Cryptography.SHA1.Create().ComputeHash(Encoding.UTF8.GetBytes(s));
    StringBuilder sb = new StringBuilder();
    for (int i = 0; i < 8; i++) sb.Append(b[i].ToString("x2"));
    return sb.ToString();
  }

  // Passages: weighted overlap with the row's key words (2) and stem words (1).
  public static double PassageScore(HashSet<string> key, HashSet<string> stem, HashSet<string> passage) {
    double s = 0;
    foreach (string w in key) if (passage.Contains(w)) s += 2 * W(w);
    foreach (string w in stem) if (!key.Contains(w) && passage.Contains(w)) s += W(w);
    return s;
  }
}

