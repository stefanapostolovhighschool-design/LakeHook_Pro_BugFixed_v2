export class FSM {
  constructor(owner, initialState, states = {}) {
    this.owner = owner;
    this.states = states;
    this.currentState = null;
    this.previousState = null;
    this.timeInState = 0;
    if (initialState) {
      this.changeState(initialState);
    }
  }

  addState(name, handlers) {
    this.states[name] = handlers;
    return this;
  }

  changeState(nextState) {
    if (this.currentState?.exit) {
      this.currentState.exit(this.owner, this);
    }
    this.previousState = this.currentState;
    this.currentState = this.states[nextState] || null;
    this.timeInState = 0;
    this.stateName = nextState;
    if (this.currentState?.enter) {
      this.currentState.enter(this.owner, this);
    }
  }

  update(dt) {
    this.timeInState += dt;
    if (this.currentState?.update) {
      this.currentState.update(this.owner, this, dt);
    }
  }

  handle(eventName, payload) {
    if (this.currentState?.handle) {
      return this.currentState.handle(this.owner, this, eventName, payload);
    }
    return false;
  }

  is(name) {
    return this.stateName === name;
  }
}
