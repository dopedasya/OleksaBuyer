"use strict";

function createAtmosphere(chatter) {
  const chords = [[48, 55, 59, 64], [45, 52, 55, 60], [50, 57, 60, 65], [43, 53, 59, 62]];
  const melody = [64, 67, 71, 67, 60, 64, 67, 64, 65, 69, 72, 69, 62, 65, 69, 67];
  const Audio = window.AudioContext || window.webkitAudioContext;
  let context;
  let music;
  let timer;
  let next;
  let step;
  let enabled = false;

  function note(pitch, start, duration, volume, output, type = "sine") {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
    envelope.gain.setValueAtTime(.0001, start);
    envelope.gain.exponentialRampToValueAtTime(volume, start + .022);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
    oscillator.connect(envelope).connect(output);
    oscillator.start(start);
    oscillator.stop(start + duration + .02);
  }

  function schedule() {
    if (context.state !== "running") return;
    if (next < context.currentTime) next = context.currentTime + .035;
    while (next < context.currentTime + .25) {
      const beat = step % 8;
      const phrase = Math.floor(step / 8) % 4;
      const chord = chords[phrase];
      if (beat % 4 === 0) note(chord[beat === 0 ? 0 : 1], next, .63, .085, music);
      if (beat === 1 || beat === 5) chord.slice(1).forEach((pitch, index) => note(pitch + 12, next + index * .02, .58, .025, music));
      if (beat % 2 === 0) note(melody[phrase * 4 + beat / 2] + 12, next, .43, .027, music, "triangle");
      step += 1;
      next += .32;
    }
  }

  function sync() {
    const audible = enabled && !document.hidden;
    clearInterval(timer);
    if (!audible) {
      chatter.pause();
      if (context && music) music.gain.setTargetAtTime(0, context.currentTime, .045);
      return;
    }
    chatter.volume = .18;
    chatter.play().catch(() => {});
    if (!Audio) return;
    context ??= new Audio();
    if (!music) {
      music = context.createGain();
      music.gain.value = 0;
      music.connect(context.destination);
    }
    context.resume().catch(() => {});
    music.gain.setTargetAtTime(.43, context.currentTime, .09);
    next = context.currentTime + .08;
    step ??= 0;
    timer = setInterval(schedule, 100);
  }

  function toggle(value) {
    enabled = value;
    sync();
  }

  function beep(notes) {
    if (!enabled || !context || document.hidden) return;
    notes.forEach((frequency, index) => {
      const pitch = 69 + 12 * Math.log2(frequency / 440);
      note(pitch, context.currentTime + index * .09, .13, .075, context.destination);
    });
  }

  return { toggle, sync, beep };
}
