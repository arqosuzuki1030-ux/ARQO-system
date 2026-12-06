// This context runs at 16 kHz. Accumulate 20 ms packets independent of render quantum.
class Capture extends AudioWorkletProcessor {
  constructor(){super();this.packet=new Int16Array(320);this.offset=0}
  process(inputs){
    for(const value of inputs[0]?.[0] || []){
      const sample=Math.max(-1,Math.min(1,value));
      this.packet[this.offset++]=Math.round(sample*(sample<0?32768:32767));
      if(this.offset===320){this.port.postMessage(this.packet.buffer,[this.packet.buffer]);this.packet=new Int16Array(320);this.offset=0}
    }
    return true;
  }
}
registerProcessor('vector-capture',Capture);
