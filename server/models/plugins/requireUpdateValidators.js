function requireUpdateValidators(schema) {
  for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate']) {
    schema.pre(operation, function enableValidators() {
      this.setOptions({ runValidators: true, context: 'query' });
    });
  }
}

export default requireUpdateValidators;
