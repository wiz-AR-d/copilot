class RawAudioProcessor extends AudioWorkletProcessor {
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    if (input && input.length >= 2) {
      const left = input[0];
      const right = input[1];

      // Convert to Int16 PCM in the Worklet to save main thread CPU
      const length = left.length;
      const buffer = new ArrayBuffer(length * 2 * 2);
      const view = new DataView(buffer);

      for (let i = 0; i < length; i++) {
        let sLeft = Math.max(-1, Math.min(1, left[i]));
        let valLeft = sLeft < 0 ? sLeft * 0x8000 : sLeft * 0x7FFF;
        view.setInt16(i * 4, valLeft, true);

        let sRight = Math.max(-1, Math.min(1, right[i]));
        let valRight = sRight < 0 ? sRight * 0x8000 : sRight * 0x7FFF;
        view.setInt16(i * 4 + 2, valRight, true);
      }

      this.port.postMessage(buffer, [buffer]);
    }
    return true;
  }
}

registerProcessor('raw-audio-processor', RawAudioProcessor);
