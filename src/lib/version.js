/**
 * version.js — インタープリター単体の配布物（java-interpreter）の版（ADR-017。版の付け方は PyVisualizer の ADR-019 決定 5）
 *
 * 画面の公開とは別に数える。約束した API・トレースの欄・toJSON の形を前と合わない形に変えたら MINOR、
 * 形は同じで同じプログラムのトレースの中身が変わったら PATCH を上げ、docs/library.md の「変更の記録」に書く。
 */
export const VERSION = '0.1.23';
