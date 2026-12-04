export class CommandController {
  armed = false;
  remote = false;
  active = null;
  pending = null;
  held = false;

  constructor({ now, lookup, canMove, canStop, send, report, pulse }) {
    Object.assign(this, { now, lookup, canMove, canStop, send, report, pulse });
  }

  press(neutral) {
    if (this.held) return false;
    this.held = true;
    this.armed = Boolean(neutral && !this.pending && !this.stopping && (!this.remote || this.canMove()));
    return this.armed;
  }

  release() {
    this.held = false;
    this.stop('Habilitación liberada');
  }

  tick(intent, { neutral, conflict, pulse = false } = {}) {
    if (!this.armed) return;
    if (conflict || (this.remote && !this.canMove())) return this.stop('Conflicto o comunicación perdida');
    if (this.active?.until) {
      if (this.now() >= this.active.until) this.stop('Fin de pulso');
      return;
    }
    if (this.active && (neutral || intent !== this.active.intent)) return this.stop('Neutral o cambio de gesto');
    if (!intent || this.active || this.pending) return;
    const command = this.lookup(intent);
    if (this.remote && !command) return this.stop('Comando ausente o ambiguo en catálogo');
    this.active = { intent, until: pulse ? this.now() + this.pulse : 0 };
    this.report('gesture', intent);
    if (this.remote) this.dispatch(command, false);
  }

  stop(reason, force = false) {
    const hadControl = this.armed || Boolean(this.active);
    this.armed = false;
    this.active = null;
    if (!hadControl && !force) return;
    this.report('stop', reason);
    if (!this.remote || this.stopping) return;
    const command = this.lookup('STOP');
    if (command && this.canStop()) this.dispatch(command, true);
    else this.report('error', 'DETENER sin canal REST o catálogo disponible.');
  }

  dispatch(command, stop) {
    if (stop) this.stopping = true;
    const operation = Promise.resolve().then(() => this.send(command, stop));
    if (!stop) this.pending = operation;
    const sequence = this.sequence = (this.sequence ?? 0) + 1;
    this.report('request', command);
    operation.then(result => {
      if (this.sequence === sequence) this.report('accepted', result);
    }, error => {
      if (this.sequence === sequence) this.report('error', error.message);
      if (!stop) this.stop('Fallo REST');
    }).finally(() => {
      if (stop) this.stopping = false;
      else this.pending = null;
    });
  }
}
